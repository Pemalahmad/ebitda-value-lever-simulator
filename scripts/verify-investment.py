"""Recompute a Value Lever result export with exact rational arithmetic."""

import argparse
import json
from math import sqrt
from fractions import Fraction
from pathlib import Path

TOLERANCE = Fraction(1, 100_000_000)
MONEY_TOLERANCE = Fraction(1, 100)
LIMIT_EPSILON = Fraction(1, 10**9)
FACTORS = {"oil": 1, "demand": 1, "freight": 1, "funding": 100, "fx": 1}


def stressed_quantiles(outcomes, probabilities, shift):
    """Cumulative stress envelope F(x) + shift, capped at one."""
    ordered = sorted(zip(outcomes, probabilities))
    cumulative = previous = Fraction(0)
    for index, (outcome, probability) in enumerate(ordered):
        cumulative += probability
        bound = Fraction(1) if index == len(ordered) - 1 else min(1, cumulative + shift)
        yield outcome, bound - previous
        previous = bound


def weighted_tail(quantiles, tail):
    amount = tail
    value = Fraction(0)
    for outcome, weight in quantiles:
        part = min(amount, weight)
        value += outcome * part
        amount -= part
    return max(0, -value / tail)


def verify_report(report):
    if not isinstance(report, dict) or report.get("schema") != "value-lever/gcc-investment/1" or report.get("kind") not in ("results", "minutes"):
        raise ValueError("Expected a GCC investment results or minutes export")
    inputs = report["inputs"]
    scenarios = inputs["scenarios"]
    weights = [Fraction(row["weight"]) for row in scenarios]
    weight_sum = sum(weights)
    if abs(weight_sum - 100) > LIMIT_EPSILON:
        raise ValueError("Scenario weights must total 100%")
    probabilities = [weight / weight_sum for weight in weights]
    shift = Fraction(inputs["probabilityShift"]) / 100
    tail = Fraction(inputs["tailMass"]) / 100
    if not 0 <= shift <= 1 or not 0 < tail <= 1:
        raise ValueError("Invalid probability shift or tail")

    def sleeve_return(sleeve, row):
        return sleeve["returnPct"] + sum(Fraction(sleeve[key]) * row[key] / scale for key, scale in FACTORS.items())

    existing = inputs["current"]
    candidate = inputs["candidate"]
    base = [sleeve_return(existing, row) for row in scenarios]
    proposed = [sleeve_return(candidate, row) - candidate["entryCost"] for row in scenarios]
    model = report["model"]
    centered_base = [value - sum(x * w for x, w in zip(base, probabilities)) for value in base]
    centered_new = [value - sum(x * w for x, w in zip(proposed, probabilities)) for value in proposed]
    base_var = sum(x**2 * w for x, w in zip(centered_base, probabilities))
    new_var = sum(x**2 * w for x, w in zip(centered_new, probabilities))
    norm = sqrt(base_var * new_var)
    if norm <= 1e-9:
        if model["scenarioCorrelation"] is not None:
            raise ValueError("Constant scenario returns do not have a defined correlation")
    else:
        covariance = sum(x * y * w for x, y, w in zip(centered_base, centered_new, probabilities))
        if abs(model["scenarioCorrelation"] - covariance / norm) > TOLERANCE:
            raise ValueError("Scenario correlation failed the independent reconciliation")
    sleeve_delta = [new - old for old, new in zip(base, proposed)]
    threshold = candidate["returnPct"] - sum(r * w for r, w in stressed_quantiles(sleeve_delta, probabilities, shift))
    if abs(model["breakEvenReturnPct"] - threshold) > TOLERANCE:
        raise ValueError("Break-even return failed the independent reconciliation")
    allocations = {"hold": 0, "pilot": inputs["pilotPct"], "full": inputs["targetPct"]}
    supplied = {row["id"]: row for row in report["model"]["options"]}
    if set(supplied) != set(allocations) or len(report["model"]["options"]) != len(allocations):
        raise ValueError("Expected exactly Hold, Pilot and Full")
    candidates = []
    for key, allocation in allocations.items():
        mix = Fraction(allocation) / 100
        returns = [(1 - mix) * a + mix * b for a, b in zip(base, proposed)]
        delta = [now - held for now, held in zip(returns, base)]
        expected = sum(value * weight for value, weight in zip(returns, probabilities))
        stressed = sum(value * weight for value, weight in stressed_quantiles(delta, probabilities, shift))
        shortfall = weighted_tail(stressed_quantiles(returns, probabilities, shift), tail)
        stress_loss = max(0, -min(returns))
        liquidity = (1 - mix) * existing["liquidPct"] + mix * candidate["liquidPct"]
        country = (1 - mix) * existing["countryPct"] + allocation
        downside = 100 * sum(weight for value, weight in zip(returns, probabilities) if value < 0)
        actuals = {
            "allocation": allocation, "expectedReturn": expected, "robustDelta": stressed, "tailLoss": shortfall,
            "worstLoss": stress_loss, "liquidity": liquidity, "concentration": country, "downside": downside,
            "netProfitAed": inputs["portfolioValue"] * expected / 100,
        }
        limits = inputs["limits"]
        eligible = (liquidity + LIMIT_EPSILON >= limits["minLiquidity"] and country <= limits["maxCountry"] + LIMIT_EPSILON
                    and shortfall <= limits["maxTailLoss"] + LIMIT_EPSILON and stress_loss <= limits["maxStressLoss"] + LIMIT_EPSILON)
        if supplied[key]["eligible"] is not eligible:
            raise ValueError(f"{key} failed the limit reconciliation")
        if len(supplied[key]["returns"]) != len(returns) or any(
            abs(given - expected_return) > TOLERANCE for given, expected_return in zip(supplied[key]["returns"], returns)
        ):
            raise ValueError(f"{key} failed the scenario return reconciliation")
        for name, value in actuals.items():
            tolerance = MONEY_TOLERANCE if name == "netProfitAed" else TOLERANCE
            if abs(supplied[key][name] - value) > tolerance:
                raise ValueError(f"{key} failed the {name} reconciliation")
        if allocation > 0 and eligible and stressed > LIMIT_EPSILON:
            candidates.append((stressed, allocation, key))
    recommendation = "hold"
    if candidates:
        best = max(item[0] for item in candidates)
        recommendation = min((item for item in candidates if best - item[0] <= LIMIT_EPSILON),
                             key=lambda item: item[1])[2]
    if report["model"]["recommendation"] != recommendation:
        raise ValueError("Allocation preference failed the independent reconciliation")
    if report["kind"] == "minutes" and report["decision"] != "hold" and report["decision"] not in {item[2] for item in candidates}:
        raise ValueError("The committee decision failed the allocation limits")
    return recommendation


def verify_comparison(report):
    if report.get("kind") != "committee-comparison":
        raise ValueError("Expected a committee comparison export")
    cases = report["cases"]
    by_id = {case["id"]: case for case in cases}
    if len(by_id) != len(cases) or report["baselineId"] not in by_id:
        raise ValueError("Each case needs a unique ID and the baseline must be included")
    baseline = by_id[report["baselineId"]]["portfolio"]
    for case in cases:
        value = case["portfolio"]
        delta = case["deltaToBaselineAedMillions"]
        if abs(value["total"] - (value["baseEv"] + value["operating"] + value["playValue"])) > TOLERANCE:
            raise ValueError(f"Operating value does not reconcile for {case['name']}")
        if max(abs(delta["value"] - value["total"] + baseline["total"]),
               abs(delta["cash"] - value["cash"] + baseline["cash"])) > TOLERANCE:
            raise ValueError(f"Baseline delta does not reconcile for {case['name']}")
        verify_report({"schema": "value-lever/gcc-investment/1", "kind": "results",
                       "inputs": case["assumptions"]["investment"], "model": case["stress"]})
    return len(cases)


def read_export(path):
    if path.stat().st_size > 256_000:
        raise ValueError("Choose an investment results or minutes export under 256 KB")
    return json.loads(path.read_text(encoding="utf-8"), parse_float=Fraction)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    args = parser.parse_args()
    try:
        report = read_export(args.export)
        if report.get("schema") == "value-lever/portfolio-comparison/1":
            count = verify_comparison(report)
            print(f"Verified operating value, comparison deltas and stress calculations for {count} saved cases.")
            raise SystemExit(0)
        result = verify_report(report)
    except (ValueError, TypeError, KeyError, OSError) as error:
        parser.exit(1, f"Verification failed: {error}\n")
    print(f"Verified scenario returns, weighted profits, tail losses, correlation, break-even, limits and preference ({result}).")

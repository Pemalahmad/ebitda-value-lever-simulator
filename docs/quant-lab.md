# Quant Lab

Open **Portfolio Lab → Quant Lab**. Experiments use reproducible seeds. The strategy workspace starts with synthetic prices, and the Data Quality view can load your own price CSV in the browser.

## Explorers

| Tool | What to vary | How to read it |
| --- | --- | --- |
| Monte Carlo | Annual drift, volatility, horizon and path count | Follow the 5th, 25th, 50th, 75th and 95th percentiles or inspect terminal outcomes. The model evolves an index starting at 100 with independent monthly lognormal shocks. |
| Efficient Frontier | Three asset return assumptions, common correlation, maximum weight and risk-free rate | Enumerates all feasible long-only weights in 1% steps. Risk is the square root of (w^{T}\Sigma w), and expected return is (w^{T}\mu). Select a point to see its allocation. |
| Central Limit Theorem | Source distribution and observations per mean | Compares the histogram of (\sqrt{n}\bar{x}) to the standard normal. Every source is centered at zero with unit population variance, and draws are independent. |
| Overfitting Visualizer | Number of trials and the training and holdout lengths | Chooses the sample Sharpe winner from training only. All trials have zero population mean and fresh holdout draws. The gap illustrates selection bias. |
| Distribution Explorer | Normal, exponential, Student t with three degrees of freedom, and bimodal draws | Compare density, dispersion, percentiles and observations outside two standard deviations. The chart clips its display at ±4. Summary metrics use the whole sample. |
| Regression Playground | True slope, noise, training share and a training outlier | Fit an intercept and slope by ordinary least squares. Inspect training R², holdout RMSE and residuals. |

The allocation grid gives an approximate mean–variance frontier for the three assumptions shown. The backtest selection experiment illustrates one failure mode and does not estimate a formal probability of backtest overfitting. [Stanford mean–variance research](https://web.stanford.edu/~boyd/papers/pdf/rob_ef_sep.pdf) · [Bailey and López de Prado on selection bias](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2460551)

The distributions use a unit-scale reference for comparison. Ordinary least squares minimizes squared training residuals. [NIST Normal Distribution](https://www.itl.nist.gov/div898/handbook/eda/section3/eda3661.htm) · [OpenStax Central Limit Theorem](https://openstax.org/books/introductory-statistics-2e/pages/7-1-the-central-limit-theorem-for-sample-means) · [NIST Linear Least Squares](https://www.itl.nist.gov/div898/handbook/pmd/section1/pmd141.htm)

## Research and backtesting

- **Signals and timing.** A modeled return from bar (t-1) to (t) uses a signal calculated through (t-2), with a fill assumed at (t-1). The intraday model flattens across UTC day boundaries and charges exit turnover. The pair model uses a rolling z-score of the log price ratio and splits gross exposure evenly across opposing legs.
- **Costs.** Fees and slippage reduce each modeled return by turnover multiplied by the combined cost in basis points. Turnover measures target changes and excludes continuous rebalancing drift. The execution comparison uses a separate synthetic buy order and a square-root impact assumption.
- **Holdout.** The split preserves time order. Strategy Validation reports three sequential holdout blocks for the same fixed rule. Choosing a strategy after inspecting those blocks would make them part of research and call for fresh validation. [scikit-learn time-series validation](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html)
- **Risk and ratios.** Drawdown is measured from the running equity peak. VaR and expected shortfall use the empirical 5% downside tail per bar. Sharpe annualizes the mean excess return divided by its sample deviation. Sortino uses downside deviation over all bars. Calmar divides compound annualized return by maximum drawdown.
- **Options.** The bull call spread displays per-unit expiry payoff given the strikes and a net premium. It covers the payoff at expiration. Intraday mark-to-market, early exercise and option pricing require additional inputs.

## CSV import

Open **Strategy research → Data Quality** and choose a CSV of 60 to 5,000 rows and at most 1 MB. Use headers `Date,Close` with optional `CloseB,Volume`. Dates can be ISO dates or timezone-qualified ISO timestamps. Prices must be positive and volume nonnegative.

The Lab checks invalid rows, duplicates and order before enabling the imported dataset. It reports the typical interval and unusually long gaps. Inspect corporate actions, data coverage and trading calendars before interpreting a backtest. Choose the number of annual bars that matches the file.

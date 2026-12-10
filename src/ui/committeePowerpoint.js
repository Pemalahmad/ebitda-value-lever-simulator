import PptxGenJS from 'pptxgenjs';

const INK = '17243A';
const MUTED = '4E6077';
const BLUE = '2453B4';
const LINE = 'D7E0F0';
const figureValue = (figure) => `${figure.value.toFixed(2)} ${figure.unit}`;
const pageWidth = 13.333;

export async function committeePowerpoint(data) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = `${data.proposalName} · Committee decision brief`;
  pptx.subject = 'Investment decision and evidence';
  pptx.author = 'Value Lever';
  pptx.theme = { headFontFace: 'Aptos Display', bodyFontFace: 'Aptos', lang: 'en-US' };

  function slide(title, subtitle) {
    const page = pptx.addSlide();
    page.background = { color: 'FFFFFF' };
    page.addShape(pptx.ShapeType.line, { x: .6, y: .52, w: 12.1, h: 0, line: { color: BLUE, width: 2.5 } });
    page.addText(title, { x: .62, y: .69, w: 12.1, h: .65, fontSize: 28, bold: true, color: INK, margin: 0, fit: 'shrink' });
    if (subtitle) page.addText(subtitle, { x: .62, y: 1.42, w: 12.05, h: .34, fontSize: 12, color: MUTED, margin: 0, fit: 'shrink' });
    page.addShape(pptx.ShapeType.line, { x: .6, y: 7.01, w: 12.1, h: 0, line: { color: LINE, width: 1 } });
    page.addText('VALUE LEVER  /  COMMITTEE BRIEF', { x: .62, y: 7.12, w: 7, h: .16, fontSize: 8, color: MUTED, margin: 0 });
    return page;
  }

  const first = slide(data.proposalName, [data.market, data.modelDate].filter(Boolean).join(' · '));
  first.addText(data.answer || 'Proposed answer pending', {
    x: .62, y: 1.92, w: 12.02, h: 1.32, fontSize: 29, bold: true, color: INK, fit: 'shrink', margin: 0, valign: 'mid',
  });
  first.addText([data.question, [data.sponsor, data.deadline].filter(Boolean).join(' · '),
    data.recommendation && `Model preference · ${data.recommendation}`].filter(Boolean).join('\n'), {
    x: .62, y: 3.42, w: 12.05, h: 1.02, fontSize: 15, color: MUTED, fit: 'shrink', margin: 0,
  });
  for (const [index, figure] of data.summary.entries()) {
    const x = .62 + index * 3.07;
    first.addShape(pptx.ShapeType.line, { x, y: 4.83, w: 2.87, h: 0, line: { color: LINE, width: 1 } });
    first.addText(figureValue(figure), { x, y: 4.98, w: 2.85, h: .52, fontSize: 24, bold: true, color: BLUE, margin: 0 });
    first.addText(`${figure.label} · ${figure.id}`, { x, y: 5.6, w: 2.83, h: .6, fontSize: 11, color: MUTED, valign: 'top', margin: 0 });
  }
  if (data.summary.length) first.addText('Figure IDs link to the companion Excel workbook.', {
    x: .62, y: 6.59, w: 12, h: .23, fontSize: 10, color: MUTED, margin: 0,
  });

  if (data.charts.length) {
    const comparison = slide('Compare allocations under the same stresses', 'Each chart point has a figure ID in the evidence workbook.');
    const chartWidth = (pageWidth - 1.6) / 2;
    for (const [index, chart] of data.charts.entries()) {
      const x = .62 + index * (chartWidth + .4);
      comparison.addText(`${chart.label} (${chart.unit})`, {
        x, y: 1.95, w: chartWidth, h: .38, fontSize: 16, bold: true, color: INK, margin: 0,
      });
      comparison.addChart(pptx.ChartType.bar, [{
        name: chart.label, labels: chart.points.map(({ name, figure }) => `${name} [${figure.id}]`),
        // The chart writer treats a numeric zero as blank in the embedded Excel sheet.
        values: chart.points.map(({ figure }) => figure.value === 0 ? '0' : figure.value),
      }], {
        x, y: 2.51, w: chartWidth, h: 3.67, barDir: 'col', catAxisLabelFontSize: 10, valAxisLabelFontSize: 10,
        showLegend: false, chartColors: [BLUE], valGridLine: { color: LINE, size: .7 },
      });
    }
    comparison.addText(`Model basis · ${data.modelBasis}`, {
      x: .62, y: 6.59, w: 12.05, h: .23, fontSize: 10, color: MUTED, margin: 0, fit: 'shrink',
    });
  }

  for (let offset = 0; offset < data.actions.length; offset += 4) {
    const workplan = slide(offset ? 'Workplan continued' : 'Test the hypotheses before committing capital', 'Ordered by impact and ability to influence');
    for (const [index, action] of data.actions.slice(offset, offset + 4).entries()) {
      const y = 1.95 + 1.19 * index;
      workplan.addText(action.hypothesis || 'Hypothesis to define', {
        x: .62, y, w: 8.8, h: .38, fontSize: 16, bold: true, color: INK, margin: 0, fit: 'shrink',
      });
      workplan.addText(action.test || 'Test to define', {
        x: .62, y: y + .45, w: 8.8, h: .54, fontSize: 12, color: MUTED, margin: 0, fit: 'shrink',
      });
      workplan.addText([action.owner || 'Owner pending', action.due || 'Due date pending', action.status].join('\n'), {
        x: 9.55, y, w: 3.1, h: .92, fontSize: 12, color: MUTED, margin: 0, fit: 'shrink',
      });
    }
  }

  const gaps = [...data.gaps, ...data.evidenceGaps.map(([name]) => `${name} needs a traceable evidence record.`)];
  const appendix = slide('Check the evidence before circulation', 'Companion file · decision-evidence.xlsx');
  const notes = ['The Figure register lists each slide figure and chart point with its reference, period and method.',
    'The Model inputs sheet holds the assumptions used for this export.',
    ...(gaps.length ? ['Open items', ...gaps.slice(0, 7), ...(gaps.length > 7 ? ['See the workbook for the remaining items.'] : [])]
      : ['The brief’s minimum evidence checks are complete.'])];
  appendix.addText(notes.join('\n\n'), { x: .62, y: 1.96, w: 11.95, h: 4.76, fontSize: 15, color: INK, valign: 'top', fit: 'shrink', margin: 0 });

  return pptx.write({ outputType: 'blob', compression: true });
}

import writeExcelFile from 'write-excel-file/universal-single-thread';

const title = (value) => ({ value, fontWeight: 'bold', backgroundColor: '#17243A', textColor: '#FFFFFF' });

function sheet(name, headers, rows, widths) {
  return {
    sheet: name,
    columns: widths.map((width) => ({ width })),
    data: [headers.map(title), ...rows.map((row) => row.map((value) => {
      if (typeof value === 'number') return { value, type: Number };
      return { value: String(value ?? ''), type: String, wrap: true };
    }))],
  };
}

export function committeeExcel(data) {
  const sheets = [
    sheet('Read me', ['Field', 'Value'], [
      ['Proposal', data.proposalName], ['Decision question', data.question], ['Proposed answer', data.answer],
      ['Owner', data.sponsor], ['Due date', data.deadline], ['Model preference', data.recommendation],
      ['Model basis', data.modelBasis], ['Model assumptions date', data.modelDate],
      ['How to trace a figure', 'Find its ID from the deck in the Figure register. Chart points use the IDs in their category labels.'],
      ['Model values', 'Editable numeric snapshots from the simulator. Run the simulator again to recalculate the model.'],
    ], [29, 90]),
    sheet('Figure register',
      ['Figure ID', 'Figure or fact', 'Value', 'Unit', 'Period', 'Type', 'Reference', 'Source location or calculation', 'Used on', 'Hypothesis'],
      data.figures.map((record) => [record.id, record.label, record.value, record.unit, record.period, record.type,
        record.source, record.locator, record.usedOn, record.hypothesis]),
      [12, 43, 18, 12, 18, 20, 44, 67, 24, 45]),
    sheet('Model inputs', ['Input field', 'Value', 'Assumptions source', 'As of'], data.inputs, [39, 40, 50, 18]),
    sheet('Workplan', ['Hypothesis', 'Analysis or test', 'Owner', 'Due date', 'Finding'], data.actions.map((row) =>
      [row.hypothesis, row.test, row.owner, row.due, row.status]), [48, 60, 27, 17, 22]),
    sheet('Open items', ['Item', 'Hypothesis', 'What is needed'],
      [...data.evidenceGaps, ...data.gaps.map((gap) => ['Brief check', '', gap])], [31, 46, 76]),
  ];

  return writeExcelFile(sheets).toBlob();
}

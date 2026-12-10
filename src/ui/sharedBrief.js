import { decisionOfficeData } from '../engine/decisionOfficeData.js';

export const briefFiles = {
  powerpoint: ['decision-brief.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  workbook: ['decision-evidence.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
};

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

export function downloadBriefFile(kind, encoded, version) {
  const [filename, type] = briefFiles[kind];
  const content = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  const href = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = href;
  link.download = version > 1 ? filename.replace(/\.(pptx|xlsx)$/, `-v${version}.$1`) : filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export async function briefAttachment(item, brief, version = 1) {
  const investment = item.assumptions.investment;
  const data = decisionOfficeData(brief, { ...item.stress, inputs: investment }, version > 1 ? `${item.name} · Version ${version}` : item.name);
  const [{ committeePowerpoint }, { committeeExcel }] = await Promise.all([
    import('./committeePowerpoint.js'), import('./committeeExcel.js'),
  ]);
  const [powerpoint, workbook] = await Promise.all([
    committeePowerpoint(data).then(toBase64), committeeExcel(data).then(toBase64),
  ]);
  return { id: item.id, investment, brief, powerpoint, workbook };
}

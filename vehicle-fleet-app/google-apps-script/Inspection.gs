/** Independent append-only inspection log; excluded from fleet snapshot rewrites. */
function inspection_(input, properties) {
  const action = input.action;
  const book = SpreadsheetApp.openById(properties.getProperty('SPREADSHEET_ID'));
  const name = 'InspectionRecords';
  const folderId = '1E1YWUx5ar1ynnww-V83SyfN-RuU3Ltwr';
  const result = (data) => output_({ ok: true, data });
  const conflict = () => output_({ ok: false, code: 'CONFLICT', error: 'Inspection state changed' });
  const lock = LockService.getScriptLock();
  const write = action === 'inspection-save' || action === 'inspection-decide';
  if (write && !lock.tryLock(20000)) return output_({ ok: false, code: 'BUSY', error: 'Storage busy' });
  try {
    let sheet = book.getSheetByName(name);
    const rows = sheet && sheet.getLastRow() > 1
      ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues() : [];
    if (action === 'inspection-ranking') {
      const vehicles = new Set(input.vehicleIds);
      const counts = new Map();
      rows.map(row => JSON.parse(row[2])).filter(x => x.date.startsWith(input.period)).forEach(x => {
        if (x.kind !== input.kind || !vehicles.has(x.vehicleId) || !x.inspector || !x.inspector.id) return;
        const entry = counts.get(x.inspector.id) || { name: x.inspector.name, count: 0 };
        entry.count++;
        counts.set(x.inspector.id, entry);
      });
      return result(Array.from(counts.values()));
    }
    if (action === 'inspection-summary') {
      return result(rows.map(row => JSON.parse(row[2])).filter(x => x.date.startsWith(input.period)).map(x => {
        return { id: x.id, kind: x.kind, date: x.date, vehicleId: x.vehicleId, plate: x.plate, category: x.category,
          createdAt: x.createdAt, ready: x.ready, failures: x.failures, approval: x.approval };
      }));
    }
    const id = input.id || (input.record && input.record.id);
    const idx = rows.findIndex(row => row[0] === id);
    const existing = idx < 0 ? null : JSON.parse(rows[idx][2]);
    if (action === 'inspection-detail') return result(existing);
    if (action === 'inspection-photo') {
      if (!existing || !existing.photoId) return output_({ ok: false, code: 'NOT_FOUND', error: 'Photo missing' });
      const file = DriveApp.getFileById(existing.photoId), parents = file.getParents();
      let belongs = false;
      while (parents.hasNext()) if (parents.next().getId() === folderId) belongs = true;
      if (!belongs || file.isTrashed() || file.getSize() > 3000000) throw new Error('Invalid inspection photo');
      const blob = file.getBlob();
      return result({ mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) });
    }
    if (action === 'inspection-decide') {
      if (!existing || existing.kind !== 'pre-job' || existing.approval !== 'pending' ||
          existing.inspector.id === input.by || (input.decision === 'approved' && !existing.ready) || !['approved','rejected'].includes(input.decision)) return conflict();
      existing.approval = input.decision;
      existing.decision = { by: input.by, at: new Date().toISOString(), note: input.note };
      sheet.getRange(idx + 2, 3).setValue(JSON.stringify(existing));
      SpreadsheetApp.flush();
      return result({ ok: true });
    }
    if (action !== 'inspection-save') throw new Error('Unsupported inspection action');
    const x = input.record;
    if (!x || !/^[0-9a-f-]{36}$/.test(x.id) || !/^\d{4}-\d{2}-\d{2}$/.test(x.date)) throw new Error('Invalid record');
    const ack = (v) => ({ id: v.id, ready: v.ready, approval: v.approval });
    if (existing) return result(ack(existing));
    if (!sheet) {
      sheet = book.insertSheet(name);
      sheet.getRange(1, 1, 1, 3).setValues([['ID','Date','Record JSON']]);
      sheet.setFrozenRows(1);
      sheet.getRange('A:C').setNumberFormat('@');
    }
    if (input.photo) {
      const match = /^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(input.photo);
      if (!match || input.photo.length > 3000000) throw new Error('Invalid photo');
      const folder = DriveApp.getFolderById(folderId);
      const name = x.id + '.' + match[2];
      const files = folder.getFilesByName(name);
      const file = files.hasNext() ? files.next() : folder.createFile(Utilities.newBlob(Utilities.base64Decode(match[3]), match[1], name));
      x.photoId = file.getId();
    }
    const row = sheet.getLastRow() + 1;
    if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
    sheet.getRange(row, 2).setNumberFormat('@');
    if (x.kind === 'vehicle') {
      const mileage = x.answers && x.answers.mileage;
      if (!Number.isInteger(mileage) || mileage < 0 || mileage > 2147483647) throw new Error('Invalid mileage');
      const fleet = book.getSheetByName('Vehicle');
      const values = fleet.getDataRange().getValues();
      const idCol = values[0].indexOf('vehicleId'), mileageCol = values[0].indexOf('currentMileage');
      const carRow = values.findIndex((r, i) => i > 0 && r[idCol] === x.vehicleId);
      if (idCol < 0 || mileageCol < 0 || carRow < 1) throw new Error('Vehicle missing');
      const current = Number(values[carRow][mileageCol]);
      if (!Number.isInteger(current) || current < 0) throw new Error('Invalid vehicle mileage');
      const requests = [{
        updateCells: {
          start: { sheetId: sheet.getSheetId(), rowIndex: row - 1, columnIndex: 0 },
          rows: [{ values: [x.id, x.date, JSON.stringify(x)].map(value => ({ userEnteredValue: { stringValue: value } })) }],
          fields: 'userEnteredValue'
        }
      }];
      if (mileage > current) requests.push({
        updateCells: {
          start: { sheetId: fleet.getSheetId(), rowIndex: carRow, columnIndex: mileageCol },
          rows: [{ values: [{ userEnteredValue: { numberValue: mileage } }] }],
          fields: 'userEnteredValue'
        }
      });
      Sheets.Spreadsheets.batchUpdate({ requests }, properties.getProperty('SPREADSHEET_ID'));
    } else sheet.getRange(row, 1, 1, 3).setValues([[x.id, x.date, JSON.stringify(x)]]);
    SpreadsheetApp.flush();
    return result(ack(x));
  } finally { if (write) lock.releaseLock(); }
}

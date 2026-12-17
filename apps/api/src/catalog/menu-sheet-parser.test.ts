import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { parseMenuSpreadsheet, parsePriceToMinor } from './menu-sheet-parser';

async function buildSampleWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();

  const main = wb.addWorksheet('Main');
  main.getRow(1).values = ['Master Menu'];
  main.getRow(2).values = ['Mingini'];
  main.getRow(4).values = ['Tanggal Generate : 14-12-2026 16:02:09'];
  main.getRow(6).values = [
    'No',
    'Kode Menu',
    'Nama Menu',
    'Kategori',
    'Sub Kategori',
    'Harga Menu',
    'Pajak',
    'Service Charge',
    'Pengganti Rp0',
    'Nama Buku Menu',
    'Deskripsi',
    'Status',
  ];
  main.getRow(7).values = [1, 'AIO', 'Aioli', 'Foods', 'Sauce Option', 0, 'NO', 'NO', 0, '', '', 'Tidak Aktif'];
  main.getRow(8).values = [36, 'BKH', 'Bubur Ketan Hitam', 'Foods', 'Bubur', 0, 'NO', 'NO', 0, 'Online', '', 'Aktif'];
  main.getRow(9).values = [
    37,
    'BKH',
    'Bubur Ketan Hitam',
    'Foods',
    'Bubur',
    '10,000.00',
    'NO',
    'NO',
    0,
    'Makan Di Tempat',
    '',
    'Aktif',
  ];

  const testData = wb.addWorksheet('Test Data');
  testData.getRow(1).values = ['Master Menu'];
  testData.getRow(6).values = [
    'No',
    'Kode Menu',
    'Nama Menu',
    'Kategori',
    'Sub Kategori',
    'Harga Menu',
    'Pajak',
    'Service Charge',
  ];
  testData.getRow(7).values = [11, 'AYB', 'Ayam BT', 'Foods', 'Chicken', '35,000.00', 'YES', 'YES'];
  testData.getRow(8).values = [51, 'CEP02', 'Ceplok  ', 'Foods', 'Add-On', '0.00', 'NO', 'NO'];
  testData.getRow(9).values = [280, 'MMK05', 'Mie Kuah Mingini', 'Foods', 'Mie', 28000, 'YES', 'YES'];

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

test('parsePriceToMinor parses formatted IDR and decimal USD strings cleanly', () => {
  assert.equal(parsePriceToMinor('35,000.00', 0), 35000);
  assert.equal(parsePriceToMinor('0.00', 0), 0);
  assert.equal(parsePriceToMinor('Rp 12.500', 0), 12500);
  assert.equal(parsePriceToMinor('15.50', 2), 1550);
  assert.equal(parsePriceToMinor(-5, 0), null);
});

test('parseMenuSpreadsheet defaults to Test Data sheet and preserves hierarchy, Rp 0 rows, and tax flags', async () => {
  const buffer = await buildSampleWorkbook();
  const parsed = await parseMenuSpreadsheet({
    buffer,
    fileName: 'mingini-menu.xlsx',
    currencyExponent: 0,
  });

  assert.equal(parsed.sheetName, 'Test Data');
  assert.deepEqual(parsed.availableSheets, ['Main', 'Test Data']);
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.skippedDuplicates, 0);

  const ayb = parsed.rows[0]!;
  assert.equal(ayb.code, 'AYB');
  assert.equal(ayb.name, 'Ayam BT');
  assert.equal(ayb.category, 'Foods');
  assert.equal(ayb.subCategory, 'Chicken');
  assert.equal(ayb.priceMinor, 35000);
  assert.equal(ayb.taxable, true);
  assert.equal(ayb.serviceChargeable, true);
  assert.equal(ayb.active, true);

  const ceplok = parsed.rows[1]!;
  assert.equal(ceplok.code, 'CEP02');
  assert.equal(ceplok.name, 'Ceplok');
  assert.equal(ceplok.priceMinor, 0);
  assert.equal(ceplok.taxable, false);
});

test('parseMenuSpreadsheet on Main sheet deduplicates Kode Menu preferring Makan Di Tempat price', async () => {
  const buffer = await buildSampleWorkbook();
  const parsed = await parseMenuSpreadsheet({
    buffer,
    fileName: 'mingini-menu.xlsx',
    sheetName: 'Main',
    currencyExponent: 0,
  });

  assert.equal(parsed.sheetName, 'Main');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.skippedDuplicates, 1);

  const aio = parsed.rows.find((r) => r.code === 'AIO')!;
  assert.equal(aio.active, false);

  const bkh = parsed.rows.find((r) => r.code === 'BKH')!;
  assert.equal(bkh.priceMinor, 10000);
  assert.equal(bkh.menuBook, 'Makan Di Tempat');
});

test('parseMenuSpreadsheet supports CSV files with Indonesian headers', async () => {
  const csv = [
    'Master Menu',
    'No,Kode Menu,Nama Menu,Kategori,Sub Kategori,Harga Menu,Pajak,Service Charge',
    '1,MGM01,Mingini Mie Goreng,Foods,Mie,"30,000.00",NO,NO',
  ].join('\n');

  const parsed = await parseMenuSpreadsheet({
    buffer: Buffer.from(csv, 'utf8'),
    fileName: 'menu.csv',
    currencyExponent: 0,
  });

  assert.equal(parsed.sheetName, 'CSV');
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0]!.code, 'MGM01');
  assert.equal(parsed.rows[0]!.category, 'Foods');
  assert.equal(parsed.rows[0]!.subCategory, 'Mie');
  assert.equal(parsed.rows[0]!.priceMinor, 30000);
});

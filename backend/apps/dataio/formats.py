"""Turn `{table: rows}` into files and back. Used for both export and import."""
import csv
import io
import json
import re
import zipfile
from datetime import datetime, timezone

from .schema import COLUMNS, FORMAT_NAME, HEADER_ALIASES, VERSION

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
MAX_UNZIPPED_BYTES = 100 * 1024 * 1024
MAX_ROWS = 100_000
# Spreadsheets run cells that start with these as formulas.
FORMULA_START = ('=', '+', '-', '@', '\t', '\r')
ESCAPED_FORMULA = re.compile(r"^'([=+\-@\t\r])")


class FormatError(ValueError):
    """The file is not something we can read at all (as opposed to a bad row inside it)."""


def _cell_out(value):
    if value is None:
        return ''
    return "'" + value if value.startswith(FORMULA_START) else value


def _cell_in(value, from_csv):
    if value is None:
        return None
    value = str(value)
    if from_csv:
        value = ESCAPED_FORMULA.sub(r'\1', value)
    return value.strip() or None


def dump_json(tables: dict, scope: str) -> bytes:
    document = {
        'format': FORMAT_NAME,
        'version': VERSION,
        'exported_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'scope': scope,
        'tables': tables,
    }
    return json.dumps(document, ensure_ascii=False, indent=2).encode('utf-8')


def dump_zip(tables: dict) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name, rows in tables.items():
            out = io.StringIO(newline='')
            writer = csv.writer(out, lineterminator='\r\n')
            writer.writerow(COLUMNS[name])
            for row in rows:
                writer.writerow([_cell_out(row[column]) for column in COLUMNS[name]])
            # BOM so Excel reads the file as UTF-8 (৳ and Bangla text survive).
            archive.writestr(f'{name}.csv', '﻿' + out.getvalue())
    return buffer.getvalue()


def _rows(table: str, records, from_csv=True) -> list:
    return [{column: _cell_in(record.get(column), from_csv) for column in COLUMNS[table]} for record in records]


def _read_csv(text: str):
    reader = csv.DictReader(io.StringIO(text.lstrip('﻿'), newline=''))
    headers = [HEADER_ALIASES.get(h, h) for h in (_header(h) for h in (reader.fieldnames or []))]
    return headers, [dict(zip(headers, row.values())) for row in reader]


def _header(name: str) -> str:
    return re.sub(r'\s+', '_', (name or '').strip().lower())


def _load_json(text: str) -> dict:
    try:
        # Keep numbers as written ("50.10"), so money never passes through a float.
        document = json.loads(text, parse_float=str, parse_int=str)
    except json.JSONDecodeError as err:
        raise FormatError(f'This is not valid JSON ({err.msg}).')
    if not isinstance(document, dict) or document.get('format') != FORMAT_NAME:
        raise FormatError('This JSON file was not exported from this app.')
    if not str(document.get('version', '')).isdigit() or int(document['version']) > VERSION:
        raise FormatError('This file has an unknown or newer format version. Update the app first.')
    tables = document.get('tables')
    if not isinstance(tables, dict):
        raise FormatError('The file has no data tables.')
    unknown = [t for t in tables if t not in COLUMNS]
    if unknown:
        raise FormatError(f"Unknown data table: {unknown[0]}.")
    for name, records in tables.items():
        if not isinstance(records, list) or not all(isinstance(r, dict) for r in records):
            raise FormatError(f'Table "{name}" must be a list of records.')
    return {name: _rows(name, records, from_csv=False) for name, records in tables.items()}


def _load_zip(data: bytes) -> dict:
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise FormatError('This zip file is damaged.')
    if sum(info.file_size for info in archive.infolist()) > MAX_UNZIPPED_BYTES:
        raise FormatError('This zip file is too large.')
    tables = {}
    for table in COLUMNS:
        if f'{table}.csv' in archive.namelist():
            _, records = _read_csv(archive.read(f'{table}.csv').decode('utf-8-sig'))
            tables[table] = _rows(table, records)
    if not tables:
        raise FormatError('The zip has none of the expected files (accounts.csv, transactions.csv, ...).')
    return tables


def _load_single_csv(text: str) -> dict:
    headers, records = _read_csv(text)
    required = {'account', 'transaction_date', 'transaction_type', 'amount'}
    missing = sorted(required - set(headers))
    if missing:
        raise FormatError(
            'A single CSV must be a transactions file with these columns: account, transaction_date, '
            f'transaction_type, amount (optional: description, category, income_source). Missing: {", ".join(missing)}.'
        )
    return {'transactions': _rows('transactions', records)}


def load(data: bytes) -> dict:
    """Read an uploaded JSON file, zip of CSVs, or single transactions CSV."""
    if len(data) > MAX_UPLOAD_BYTES:
        raise FormatError('The file is larger than 20 MB.')
    if data[:2] == b'PK':
        tables = _load_zip(data)
    else:
        try:
            text = data.decode('utf-8-sig')
        except UnicodeDecodeError:
            raise FormatError('The file is not UTF-8 text. Save the CSV as "CSV UTF-8".')
        tables = _load_json(text) if text.lstrip().startswith('{') else _load_single_csv(text)
    if sum(len(rows) for rows in tables.values()) > MAX_ROWS:
        raise FormatError(f'The file has more than {MAX_ROWS:,} rows.')
    return tables

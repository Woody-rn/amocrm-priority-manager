import * as XLSX from 'xlsx';

export interface ExcelColumnDef<T> {
    header: string;
    value: (row: T) => string | number | null | undefined;
    width?: number;
}

export function exportToExcel<T>(
    rows: T[],
    columns: ExcelColumnDef<T>[],
    sheetName: string,
    fileNamePrefix: string
): void {
    const headers = columns.map((c) => c.header);
    const matrix: Array<Array<string | number>> = [headers];

    for (const row of rows) {
        const line = columns.map((col) => {
            const raw = col.value(row);
            if (raw === null || raw === undefined) return '';
            return raw;
        });
        matrix.push(line);
    }

    const worksheet = XLSX.utils.aoa_to_sheet(matrix);

    // Автоподбор ширины колонок
    worksheet['!cols'] = columns.map((col, colIdx) => {
        if (col.width) return { wch: col.width };

        let maxLen = col.header.length;
        for (let r = 1; r < matrix.length; r++) {
            const cellVal = String(matrix[r][colIdx] ?? '');
            if (cellVal.length > maxLen) {
                maxLen = Math.min(cellVal.length, 60);
            }
        }
        return { wch: Math.max(12, maxLen + 3) };
    });

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));

    const dateStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(workbook, `${fileNamePrefix}-${dateStr}.xlsx`);
}

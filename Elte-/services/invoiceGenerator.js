const PDFDocument = require('pdfkit');

function generateInvoicePdf(invoice, items, dataCallback, endCallback) {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });

    doc.on('data', dataCallback);
    doc.on('end', endCallback);

    // Betűtípus beállítása (alapértelmezett, ami támogatja az ékezeteket)
    doc.font('Helvetica');

    // Fejléc
    generateHeader(doc, invoice);
    // Vevő adatai
    generateCustomerInformation(doc, invoice);
    // Számlatételek táblázat
    generateInvoiceTable(doc, invoice, items);
    // Lábléc
    generateFooter(doc);

    doc.end();
}

function generateHeader(doc, invoice) {
    doc.fontSize(20)
        .text('SZÁMLA', { align: 'right' })
        .fontSize(10)
        .text(`Számlaszám: ${invoice.invoice_number}`, { align: 'right' })
        .text(`Kiállítás dátuma: ${new Date(invoice.issue_date).toLocaleDateString('hu-HU')}`, { align: 'right' })
        .text(`Fizetési határidő: ${new Date(invoice.due_date).toLocaleDateString('hu-HU')}`, { align: 'right' })
        .moveDown();
        
    doc.fontSize(14)
        .text('Kibocsátó:', 50, 100)
        .fontSize(12)
        .text('ELTE Sport Kft.', 50, 120)
        .text(invoice.facility_name, 50, 135)
        .text(invoice.facility_address || '', 50, 150)
        .moveDown();
}

function generateCustomerInformation(doc, invoice) {
    doc.fontSize(14).text('Vevő:', 50, 200);
    doc.fontSize(12)
        .text(invoice.user_fullname, 50, 215)
        .text(invoice.user_email, 50, 230)
        .moveDown(2);
}

function generateInvoiceTable(doc, invoice, items) {
    let i;
    const invoiceTableTop = 300;

    doc.font('Helvetica-Bold');
    // Táblázat fejléc
    generateTableRow(
        doc,
        invoiceTableTop,
        '#',
        'Tétel leírása',
        'Egységár',
        'Mennyiség',
        'Összesen'
    );
    generateHr(doc, invoiceTableTop + 20);
    doc.font('Helvetica');

    // Táblázat sorai
    for (i = 0; i < items.length; i++) {
        const item = items[i];
        const position = invoiceTableTop + (i + 1) * 30;
        generateTableRow(
            doc,
            position,
            i + 1,
            item.description,
            formatCurrency(item.unit_price),
            item.quantity,
            formatCurrency(item.total_price)
        );
        generateHr(doc, position + 20);
    }

    // Végösszeg
    const subtotalPosition = invoiceTableTop + (i + 1) * 30;
    doc.font('Helvetica-Bold');
    generateTableRow(
        doc,
        subtotalPosition,
        '',
        '',
        'Végösszeg',
        '',
        formatCurrency(invoice.total_amount)
    );
    doc.font('Helvetica');
}

function generateFooter(doc) {
    doc.fontSize(10)
        .text(
            'Köszönjük a vásárlást!',
            50,
            780,
            { align: 'center', width: 500 }
        );
}

// Segédfüggvények
function generateTableRow(doc, y, c1, c2, c3, c4, c5) {
    doc.fontSize(10)
        .text(c1, 50, y)
        .text(c2, 100, y)
        .text(c3, 280, y, { width: 90, align: 'right' })
        .text(c4, 370, y, { width: 90, align: 'right' })
        .text(c5, 0, y, { align: 'right' });
}

function generateHr(doc, y) {
    doc.strokeColor('#aaaaaa')
        .lineWidth(1)
        .moveTo(50, y)
        .lineTo(550, y)
        .stroke();
}

function formatCurrency(amount) {
    return `${parseFloat(amount).toLocaleString('hu-HU')} Ft`;
}

module.exports = { generateInvoicePdf };

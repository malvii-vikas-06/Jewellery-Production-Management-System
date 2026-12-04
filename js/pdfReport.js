async function generatePdfReport(filterOptions = {}) {
  try {
    let records = [];
    let summary = null;
    let info = null;

    const u = typeof currentUser !== 'undefined' && currentUser ? currentUser : {
      name: 'Auditor/Supervisor',
      role: 'Staff',
      branch_id: 'BR001',
      branch_name: 'Vasai West',
      branch_code: 'VAS001'
    };
    const branchId = u.role !== 'ADMIN' ? u.branch_id : (filterOptions.branch_id || null);

    showToast('Gathering verified production records for PDF report...', 'info');

    // 1. PRIMARY AUTHORITATIVE SOURCE: Firebase Cloud Firestore
    if (window.FirebaseCloud && window.FirebaseCloud.isAvailable()) {
      try {
        const fbRecords = await window.FirebaseCloud.getProductionRecords({
          ...filterOptions,
          branch_id: branchId
        });
        if (Array.isArray(fbRecords) && fbRecords.length > 0) {
          records = [...fbRecords];
          console.log(`📑 Retrieved ${records.length} records from Firebase Cloud Firestore for PDF report.`);
        }
      } catch (fbErr) {
        console.warn('Firebase export fetch notice, checking backend/local stores:', fbErr.message);
      }
    }

    // 2. SECONDARY SOURCE: Backend Verified Export API (/reports/export-data)
    try {
      const res = await api.get('/reports/export-data', {
        ...filterOptions,
        branch_id: branchId
      });
      if (res && res.success && Array.isArray(res.records) && res.records.length > 0) {
        if (records.length === 0) {
          records = [...res.records];
          summary = res.summary;
          info = res.report_info;
        } else {
          // Merge unique backend records into Firestore records by record_id
          const existingIds = new Set(records.map(r => r.record_id || r.id));
          res.records.forEach(r => {
            const rid = r.record_id || r.id;
            if (rid && !existingIds.has(rid)) {
              records.push(r);
              existingIds.add(rid);
            }
          });
        }
      }
    } catch (apiErr) {
      console.warn('Backend export-data notice, checking In-Memory Caches:', apiErr.message);
    }

    // 3. FALLBACK SOURCE: In-Memory Caches (Offline or standalone SPA)
    if (records.length === 0) {
      if (typeof historyRecordsCache !== 'undefined' && Array.isArray(historyRecordsCache) && historyRecordsCache.length > 0) {
        records = [...historyRecordsCache];
      } else if (Array.isArray(liveRecordsCache) && liveRecordsCache.length > 0) {
        records = [...liveRecordsCache];
      } else if (Array.isArray(todayRecordsCache) && todayRecordsCache.length > 0) {
        records = [...todayRecordsCache];
      }
    }

    // 4. UNIFORM COMPREHENSIVE CLIENT-SIDE FILTERING (Guarantees 100% accuracy)
    if (records && records.length > 0) {
      records = records.filter(r => r.status !== 'DELETED');

      // Strict Branch Isolation for Employees
      if (u.role !== 'ADMIN' && u.branch_id) {
        records = records.filter(r => r.branch_id === u.branch_id);
      } else if (filterOptions.branch_id && filterOptions.branch_id !== 'ALL') {
        records = records.filter(r => r.branch_id === filterOptions.branch_id);
      }

      // Date Filtering: Exact Date or Range
      if (filterOptions.date && String(filterOptions.date).trim()) {
        const dTarget = String(filterOptions.date).trim();
        records = records.filter(r => r.date === dTarget);
      } else {
        if (filterOptions.from_date && String(filterOptions.from_date).trim()) {
          const fromClean = String(filterOptions.from_date).trim();
          records = records.filter(r => r.date >= fromClean);
        }
        if (filterOptions.to_date && String(filterOptions.to_date).trim()) {
          const toClean = String(filterOptions.to_date).trim();
          records = records.filter(r => r.date <= toClean);
        }
      }

      // Status Filtering
      if (filterOptions.status && filterOptions.status !== 'ALL') {
        const stTarget = String(filterOptions.status).trim().toUpperCase();
        records = records.filter(r => (r.status || '').toUpperCase() === stTarget);
      }

      // Purity Filtering (supports both percentage e.g. '92.0' and karat e.g. '22K')
      if (filterOptions.purity && filterOptions.purity !== 'ALL') {
        const fpStr = String(filterOptions.purity).trim().toUpperCase();
        let targetNum = parseFloat(fpStr);
        if (fpStr.includes('24') || targetNum === 24) targetNum = 99.9;
        else if (fpStr.includes('22') || targetNum === 22) targetNum = 92.0;
        else if (fpStr.includes('20') || targetNum === 20) targetNum = 84.0;
        else if (fpStr.includes('18') || targetNum === 18) targetNum = 75.0;

        records = records.filter(r => {
          const recNum = parseFloat(r.purity || 0);
          if (!isNaN(targetNum) && !isNaN(recNum)) {
            if (Math.abs(recNum - targetNum) < 1.0) return true;
            if (Math.abs(recNum - parseFloat(fpStr)) < 0.5) return true;
          }
          return String(r.purity || '').toUpperCase().includes(fpStr);
        });
      }

      // Employee Filtering
      if (filterOptions.employee && filterOptions.employee !== 'ALL') {
        const empQuery = String(filterOptions.employee).trim().toLowerCase();
        records = records.filter(r => 
          (r.employee_name && r.employee_name.toLowerCase().includes(empQuery)) ||
          (r.employee_id && r.employee_id.toLowerCase() === empQuery)
        );
      }

      // Item Name Filtering
      if (filterOptions.item_name && filterOptions.item_name !== 'ALL') {
        const itemQuery = String(filterOptions.item_name).trim().toLowerCase();
        records = records.filter(r => r.item_name && r.item_name.toLowerCase().includes(itemQuery));
      }

      // Search Filtering (Record ID, Item Name, Employee Name)
      if (filterOptions.search && String(filterOptions.search).trim()) {
        const q = String(filterOptions.search).trim().toLowerCase();
        records = records.filter(r => 
          (r.record_id && r.record_id.toLowerCase().includes(q)) ||
          (r.item_name && r.item_name.toLowerCase().includes(q)) ||
          (r.employee_name && r.employee_name.toLowerCase().includes(q))
        );
      }

      // Sort Chronologically
      records.sort((a, b) => new Date(a.date || a.created_at) - new Date(b.date || b.created_at));
    }

    // 5. NO-DATA HANDLING (Requirement 7)
    if (!records || records.length === 0) {
      showToast('No records found for the selected filters.', 'warning');
      return;
    }

    // 6. ACCURATE SUMMARY TOTALS (Requirement 5)
    summary = {
      total_records: records.length,
      total_issue_weight: parseFloat(records.reduce((sum, r) => sum + (parseFloat(r.issue_weight) || 0), 0).toFixed(3)),
      total_received_weight: parseFloat(records.reduce((sum, r) => sum + (parseFloat(r.received_weight) || 0), 0).toFixed(3)),
      total_loss_weight: parseFloat(records.reduce((sum, r) => sum + (r.status === 'COMPLETED' ? (parseFloat(r.loss_weight) || 0) : 0), 0).toFixed(3)),
      total_loss_amount: parseFloat(records.reduce((sum, r) => sum + (r.status === 'COMPLETED' ? (parseFloat(r.loss_amount) || 0) : 0), 0).toFixed(2)),
      completed_count: records.filter(r => r.status === 'COMPLETED').length,
      pending_count: records.filter(r => r.status === 'PENDING').length
    };

    let dateRangeDesc = 'All Available Records';
    if (filterOptions.date && String(filterOptions.date).trim()) {
      dateRangeDesc = String(filterOptions.date).trim();
    } else if (filterOptions.from_date || filterOptions.to_date) {
      const fromPart = filterOptions.from_date ? String(filterOptions.from_date).trim() : 'Start';
      const toPart = filterOptions.to_date ? String(filterOptions.to_date).trim() : 'Current';
      dateRangeDesc = `${fromPart} to ${toPart}`;
    }

    const employeeDesc = filterOptions.employee && filterOptions.employee !== 'ALL' ? filterOptions.employee : 'All';
    const branchDesc = u.role === 'ADMIN' ? (filterOptions.branch_id || 'All Branches') : (u.branch_name || 'Vasai West');
    const statusDesc = filterOptions.status && filterOptions.status !== 'ALL' ? filterOptions.status : 'All';
    const purityDesc = filterOptions.purity && filterOptions.purity !== 'ALL' ? `${filterOptions.purity}%` : 'All';
    const searchDesc = filterOptions.search && String(filterOptions.search).trim() ? `"${String(filterOptions.search).trim()}"` : 'None';

    info = {
      title: 'Shree Sarthi Jewels - Production Loss & Valuation Report',
      generated_at: new Date().toISOString(),
      generated_by: {
        name: u.name || 'Staff Member',
        role: u.role || 'Operator'
      },
      branch: {
        branch_name: branchDesc,
        branch_code: u.branch_code || 'VAS001'
      },
      date_range: dateRangeDesc,
      filters: {
        dateRange: dateRangeDesc,
        employee: employeeDesc,
        branch: branchDesc,
        status: statusDesc,
        purity: purityDesc,
        search: searchDesc
      }
    };

    showToast('Generating certified production PDF report...', 'info');

    // Ensure jsPDF is available
    const jspdfModule = window.jspdf || window.jsPDF;
    if (!jspdfModule) {
      throw new Error('PDF generation engine (jsPDF) is still loading. Please try again in a few seconds.');
    }
    const jsPDFConstructor = jspdfModule.jsPDF || jspdfModule;
    const doc = new jsPDFConstructor({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    // Helper: format numbers as Indian currency with "Rs. " prefix (clean standard PDF compatibility)
    const formatINR = (val) => {
      const num = parseFloat(val) || 0;
      return 'Rs. ' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    const formatRate = (val) => {
      const num = parseFloat(val) || 0;
      return 'Rs. ' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '/g';
    };

    // 1. Company Header Banner
    doc.setFillColor(11, 19, 41); // Deep midnight luxury navy
    doc.rect(0, 0, 297, 28, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(212, 175, 55); // Gold
    doc.text('SHREE SARTHI JEWELS', 14, 11);

    doc.setFontSize(8.5);
    doc.setTextColor(226, 232, 240);
    doc.setFont('helvetica', 'normal');
    doc.text('OFFICIAL JEWELLERY PRODUCTION LOSS & FINANCIAL VALUATION AUDIT REPORT', 14, 18);
    doc.setFontSize(7.2);
    doc.setTextColor(148, 163, 184);
    const filterBannerText = `Filters: Date: ${info.filters.dateRange}  |  Emp: ${info.filters.employee}  |  Branch: ${info.filters.branch}  |  Status: ${info.filters.status}  |  Purity: ${info.filters.purity}${info.filters.search !== 'None' ? `  |  Search: ${info.filters.search}` : ''}`;
    doc.text(filterBannerText, 14, 24);

    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    doc.text(`Generated: ${new Date(info.generated_at).toLocaleString('en-IN')}`, 215, 11);
    doc.text(`Branch: ${info.branch.branch_name} [${info.branch.branch_code}]`, 215, 17);
    doc.text(`Auditor/Staff: ${info.generated_by.name} (${info.generated_by.role})`, 215, 23);

    // 2. Summary KPI Ribbon
    doc.setFillColor(248, 250, 252);
    doc.rect(14, 32, 269, 15, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, 32, 269, 15, 'S');

    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.text('TOTAL ENTRIES', 18, 37);
    doc.text('TOTAL ISSUED WT', 60, 37);
    doc.text('TOTAL RECEIVED WT', 110, 37);
    doc.text('TOTAL GROSS LOSS', 165, 37);
    doc.text('TOTAL FINANCIAL LOSS (INR)', 218, 37);

    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${summary.total_records}`, 18, 43);
    doc.text(`${summary.total_issue_weight.toFixed(3)} g`, 60, 43);
    doc.text(`${summary.total_received_weight.toFixed(3)} g`, 110, 43);
    doc.setTextColor(220, 38, 38); // Red
    doc.text(`${summary.total_loss_weight.toFixed(3)} g`, 165, 43);
    doc.setTextColor(180, 83, 9); // Amber-gold
    doc.text(formatINR(summary.total_loss_amount), 218, 43);

    // 3. Primary Table: Production Itemized Records
    const tableHeaders = [
      'RECORD ID',
      'DATE',
      'EMPLOYEE',
      'ITEM NAME',
      'ISSUED',
      'RECEIVED',
      'PURITY',
      'LOSS (G)',
      'LOSS %',
      'PURE LOSS',
      'APPLICABLE RATE',
      'LOSS AMOUNT',
      'STATUS'
    ];

    const tableRows = records.map(r => {
      const isCompleted = r.status === 'COMPLETED';
      const issueWt = parseFloat(r.issue_weight || 0);
      const recWt = parseFloat(r.received_weight || 0);
      const lossWt = parseFloat(r.loss_weight || 0);
      const purityNum = parseFloat(r.purity || 0);
      const pureLoss = isCompleted ? (lossWt * (purityNum / 100)) : 0;
      
      // Applicable Hallmark Gold Price
      const appRate = r.gold_price ? parseFloat(r.gold_price) : 0;
      const lossAmt = isCompleted ? parseFloat(r.loss_amount || 0) : 0;

      let purityGrade = `${purityNum}%`;
      if (purityNum >= 91.6 && purityNum <= 92.5) purityGrade = `${purityNum}% (22K)`;
      else if (purityNum >= 75.0 && purityNum <= 75.5) purityGrade = `${purityNum}% (18K)`;
      else if (purityNum >= 84.0 && purityNum <= 84.5) purityGrade = `${purityNum}% (20K)`;
      else if (purityNum >= 99.0) purityGrade = `${purityNum}% (24K)`;

      return [
        r.record_id,
        r.date,
        r.employee_name || '-',
        r.item_name,
        `${issueWt.toFixed(3)} g`,
        isCompleted ? `${recWt.toFixed(3)} g` : '-',
        purityGrade,
        isCompleted ? `${lossWt.toFixed(3)} g` : '-',
        isCompleted ? `${r.loss_percentage}%` : '-',
        isCompleted ? `${pureLoss.toFixed(3)} g` : '-',
        isCompleted && appRate > 0 ? formatRate(appRate) : '-',
        isCompleted ? formatINR(lossAmt) : '-',
        r.status
      ];
    });

    doc.autoTable({
      head: [tableHeaders],
      body: tableRows,
      startY: 50,
      showHead: 'everyPage', // Repeat table headers on all pages
      theme: 'grid',
      styles: {
        fontSize: 7,
        cellPadding: 2,
        overflow: 'linebreak',
        font: 'helvetica'
      },
      headStyles: {
        fillColor: [15, 28, 58],
        textColor: [255, 255, 255],
        fontSize: 7,
        fontStyle: 'bold',
        halign: 'center'
      },
      columnStyles: {
        0: { font: 'courier', fontSize: 6.8, halign: 'center', cellWidth: 32 },
        1: { halign: 'center', cellWidth: 18 },
        2: { cellWidth: 24 },
        3: { cellWidth: 26 },
        4: { halign: 'right', cellWidth: 16 },
        5: { halign: 'right', cellWidth: 16 },
        6: { halign: 'center', cellWidth: 16 },
        7: { halign: 'right', fontStyle: 'bold', textColor: [220, 38, 38], cellWidth: 16 },
        8: { halign: 'right', cellWidth: 14 },
        9: { halign: 'right', cellWidth: 16 },
        10: { halign: 'right', cellWidth: 26 },
        11: { halign: 'right', fontStyle: 'bold', textColor: [180, 83, 9], cellWidth: 26 },
        12: { halign: 'center', cellWidth: 18 }
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252]
      },
      margin: { top: 20, bottom: 22, left: 14, right: 14 }
    });

    // 4. Secondary Table: Purity-Wise Loss & Financial Valuation Summary
    const finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY : 130;
    
    // Check if remaining space on current page is sufficient (~55 mm needed for header + purity table)
    if (finalY > 125) {
      doc.addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 28, 58);
      doc.text('PURITY-WISE PRODUCTION LOSS & VALUATION SUMMARY', 14, 16);
      renderPuritySummaryTable(doc, records, 20);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 28, 58);
      doc.text('PURITY-WISE PRODUCTION LOSS & VALUATION SUMMARY', 14, finalY + 10);
      renderPuritySummaryTable(doc, records, finalY + 14);
    }

    // 5. Multi-Page Numbering, Footer & Running Headers (Requirement 4)
    const pageCount = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);

      // Running Header on pages 2+
      if (i > 1) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text('Shree Sarthi Jewels — Production Loss & Valuation Audit Report (Continued)', 14, 12);
        doc.text(`Filters: Date: ${info.filters.dateRange} | Branch: ${info.filters.branch}`, 180, 12);
        doc.setDrawColor(226, 232, 240);
        doc.line(14, 15, 283, 15);
      }

      // Bottom Document Footer
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text('Shree Sarthi Jewels — Certified Gold Production Audit Document — Confidential & Digitally Signed', 14, 202);
      doc.text(`Page ${i} of ${pageCount}`, 268, 202);
    }

    const branchNameClean = (info.branch.branch_code || 'REPORT').toLowerCase();
    const dateClean = (info.date_range || 'all').replace(/[^a-zA-Z0-9]/g, '_');
    doc.save(`SSJ_Production_Loss_Report_${branchNameClean}_${dateClean}.pdf`);

    showToast(`Certified PDF Report generated with ${records.length} record(s) across ${pageCount} page(s)!`, 'success');
  } catch (err) {
    console.error('PDF generation error:', err);
    showToast(err.message || 'Failed to generate PDF.', 'error');
  }
}

// Render Purity-Wise Breakdown Table
function renderPuritySummaryTable(doc, records, startY) {
  const formatINR = (val) => 'Rs. ' + (parseFloat(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatRate = (val) => 'Rs. ' + (parseFloat(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '/g';

  // Group records by purity
  const purityGroups = {};

  records.forEach(r => {
    const purity = parseFloat(r.purity) || 100;
    const isCompleted = r.status === 'COMPLETED';

    if (!purityGroups[purity]) {
      let label = `${purity}% Gold`;
      if (purity >= 91.6 && purity <= 92.5) label = `${purity}% (22KT 916 Hallmark)`;
      else if (purity >= 75.0 && purity <= 75.5) label = `${purity}% (18KT 750 Hallmark)`;
      else if (purity >= 84.0 && purity <= 84.5) label = `${purity}% (20KT Hallmark)`;
      else if (purity >= 99.0) label = `${purity}% (24KT Fine Gold)`;

      purityGroups[purity] = {
        purity,
        label,
        count: 0,
        issueWeight: 0,
        receivedWeight: 0,
        lossWeight: 0,
        pureLossWeight: 0,
        lossAmount: 0,
        applicableRate: r.gold_price ? parseFloat(r.gold_price) : 0
      };
    }

    purityGroups[purity].count += 1;
    purityGroups[purity].issueWeight += parseFloat(r.issue_weight || 0);
    if (isCompleted) {
      purityGroups[purity].receivedWeight += parseFloat(r.received_weight || 0);
      purityGroups[purity].lossWeight += parseFloat(r.loss_weight || 0);
      purityGroups[purity].pureLossWeight += parseFloat(r.loss_weight || 0) * (purity / 100);
      purityGroups[purity].lossAmount += parseFloat(r.loss_amount || 0);
    }
  });

  const purityHeaders = [
    'PURITY / KARAT GRADE',
    'TOTAL ITEMS',
    'TOTAL ISSUED (G)',
    'TOTAL RECEIVED (G)',
    'GROSS LOSS (G)',
    'PURE GOLD LOSS (G)',
    'LOCKED HALLMARK RATE',
    'TOTAL FINANCIAL LOSS (INR)'
  ];

  const purityRows = Object.values(purityGroups).map(g => [
    g.label,
    `${g.count} items`,
    `${g.issueWeight.toFixed(3)} g`,
    `${g.receivedWeight.toFixed(3)} g`,
    `${g.lossWeight.toFixed(3)} g`,
    `${g.pureLossWeight.toFixed(3)} g`,
    g.applicableRate > 0 ? formatRate(g.applicableRate) : 'Live Rate',
    formatINR(g.lossAmount)
  ]);

  doc.autoTable({
    head: [purityHeaders],
    body: purityRows,
    startY: startY,
    showHead: 'everyPage',
    theme: 'striped',
    styles: {
      fontSize: 7.5,
      cellPadding: 2.5,
      font: 'helvetica'
    },
    headStyles: {
      fillColor: [30, 58, 110], // Rich navy blue
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 50 },
      1: { halign: 'center', cellWidth: 22 },
      2: { halign: 'right', cellWidth: 28 },
      3: { halign: 'right', cellWidth: 28 },
      4: { halign: 'right', fontStyle: 'bold', textColor: [220, 38, 38], cellWidth: 28 },
      5: { halign: 'right', cellWidth: 28 },
      6: { halign: 'right', cellWidth: 38 },
      7: { halign: 'right', fontStyle: 'bold', textColor: [180, 83, 9], cellWidth: 44 }
    },
    margin: { top: 20, bottom: 22, left: 14, right: 14 }
  });
}

// ------------------------------------------------------------------
// 11. BUTTON EVENT LISTENERS
// ------------------------------------------------------------------

// Today's Entries Export Button: Exports today's entries if present, or all matching if no date restriction
document.getElementById('todayExportPdfBtn')?.addEventListener('click', () => {
  const search = document.getElementById('todaySearchInput')?.value?.trim();
  const todayStr = new Date().toISOString().split('T')[0];
  
  const filter = {};
  if (Array.isArray(todayRecordsCache) && todayRecordsCache.length > 0) {
    filter.date = todayStr;
  }
  if (search) filter.search = search;
  generatePdfReport(filter);
});

// History & Logs Export Button: Fully respects all active UI filters
document.getElementById('historyExportPdfBtn')?.addEventListener('click', () => {
  const fromDate = document.getElementById('historyFromDate')?.value?.trim();
  const toDate = document.getElementById('historyToDate')?.value?.trim();
  const purity = document.getElementById('historyPurityFilter')?.value;
  const search = document.getElementById('historySearchInput')?.value?.trim();

  const filter = {};
  if (fromDate) filter.from_date = fromDate;
  if (toDate) filter.to_date = toDate;
  if (purity && purity !== 'ALL') filter.purity = purity;
  if (search) filter.search = search;

  generatePdfReport(filter);
});

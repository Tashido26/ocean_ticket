export function selectPassengerTickets(allTickets, pnrs, selection, type, isPaid) {
    const wanted = new Set(pnrs.map(p => p.trim().toUpperCase()).filter(Boolean));
    const candidates = allTickets.filter(t => wanted.has(String(t.booking_reference || t.pnr || '').trim().toUpperCase()));
    const found = new Set(candidates.map(t => String(t.booking_reference || t.pnr || '').trim().toUpperCase()));
    const missing = [...wanted].filter(p => !found.has(p));
    if (missing.length) throw new Error(`PNRs not found: ${missing.join(', ')}`);
    if (!selection?.ids?.length) throw new Error('Select at least one passenger ticket.');
    if (new Set(selection.ids).size !== selection.ids.length) throw new Error('Duplicate ticket selection.');
    const tickets = selection.ids.map(id => {
        const matches = candidates.filter(t => String(t.id) === id);
        if (matches.length !== 1) throw new Error('Ticket selection changed. Reload the passenger list.');
        return matches[0];
    });
    if (tickets.some(t => !String(t.name || '').trim())) throw new Error('Selected tickets must have passenger names.');
    return tickets.map(t => {
        const adjustment = Number(selection.adjustments?.[String(t.id)] || 0);
        const dateChange = Number(t.date_change || t.date_change_fee || t.date_change_fees || 0);
        const total = Number(t.net_amount || 0) + Number(t.extra_fare || 0) + Number(t.sub_agent_fare || 0) + dateChange + adjustment;
        if (!Number.isFinite(adjustment) || !Number.isFinite(total) || total < 0) throw new Error('Invalid ticket amount or adjustment.');
        if (type === 'Receipt' && adjustment !== 0) throw new Error('Receipt adjustments are not supported in passenger mode; use the recorded paid amount.');
        return { ...t, net_amount: Number(t.net_amount || 0), sub_agent_fare: Number(t.sub_agent_fare || 0), extra_fare: Number(t.extra_fare || 0) + adjustment, date_change: dateChange, invoicePassengerSelection: true };
    });
}

export function receiptPaymentLabels(tickets, isPaid) {
    const paidCount = tickets.filter(isPaid).length;
    const allPaid = tickets.length > 0 && paidCount === tickets.length;
    return {
        // Receipt display is independent of the booking's recorded payment status.
        status: 'Paid',
        totalLabel: allPaid ? 'Amount Received' : 'Voucher Total'
    };
}


/**
 * Removes fee / balance rows (Date Change, Seat, other "(Fees)" rows) from an invoice ticket list
 * and zeroes any date-change amount stored directly on the original ticket rows, so the document
 * only shows the originally issued route(s).
 * @param {Array} tickets
 * @param {(t: object) => boolean} isFeeRow
 */
export function excludeFeeRowsForInvoice(tickets, isFeeRow) {
    return (tickets || [])
        .filter(t => !isFeeRow(t))
        .map(t => ({ ...t, date_change: 0, date_change_fee: 0, date_change_fees: 0 }));
}

/**
 * Filters PNR tickets for Invoice / Receipt generation according to fee & per-item exclusions.
 * - `excludeFees`: drops `(Fees)` / `(Seat)` rows and zeroes inline `date_change` on base tickets.
 * - `excludedIds`: drops specific ticket IDs unchecked by the user (e.g. a single leg or fee row).
 */
export function filterTicketsForInvoice(tickets, options = {}, isFeeRow = () => false) {
    const excludeFees = Boolean(options?.excludeFees);
    const excludedIds = options?.excludedIds instanceof Set
        ? options.excludedIds
        : new Set((options?.excludedIds || []).map(String));

    let result = (tickets || []).filter(t => {
        if (!t) return false;
        if (t.id !== undefined && t.id !== null && excludedIds.has(String(t.id))) return false;
        if (excludeFees && isFeeRow(t)) return false;
        return true;
    });

    if (excludeFees) {
        result = result.map(t => ({
            ...t,
            date_change: 0,
            date_change_fee: 0,
            date_change_fees: 0
        }));
    }
    return result;
}

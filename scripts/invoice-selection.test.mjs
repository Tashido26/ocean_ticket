import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { selectPassengerTickets, receiptPaymentLabels, excludeFeeRowsForInvoice, filterTicketsForInvoice } from '../invoice-selection.mjs';

const ticket = (id, name, pnr, departure, destination) => ({ id, name, booking_reference: pnr, departure, destination, departing_on: '2026-09-20', net_amount: 100, extra_fare: 10, sub_agent_fare: 5, paid: true, airline: id === 'a' ? 'MNA' : 'MAI' });
const tickets = [ticket('a', 'AYE AYE LATT', 'OUT', 'Yangon', 'Heho'), ticket('b', 'AYE AYE LATT', 'BACK', 'Heho', 'Yangon'), ticket('c', 'THAW ZIN BO', 'BACK', 'Heho', 'Yangon')];
const select = (ids, type = 'Invoice', adjustments = {}, data = tickets, pnrs = ['OUT', 'BACK']) => selectPassengerTickets(data, pnrs, { ids, adjustments }, type, t => t.paid === true);
test('selects only explicit record IDs across PNRs and airlines without mutation', () => {
    const before = JSON.stringify(tickets);
    const selected = select(['a', 'b'], 'Invoice', { a: -5 });
    assert.deepEqual(selected.map(t => t.id), ['a', 'b']);
    assert.equal(selected[0].extra_fare, 5);
    assert.notEqual(selected[0].airline, selected[1].airline);
    assert.equal(JSON.stringify(tickets), before);
});
test('rejects missing, duplicate, stale, and out-of-PNR selections', () => {
    for (const ids of [[], ['a', 'a'], ['missing']]) assert.throws(() => select(ids));
    assert.throws(() => select(['a'], 'Invoice', {}, tickets, ['BACK']));
    assert.throws(() => select(['a'], 'Invoice', {}, tickets, ['OUT', 'TYPO']), /PNRs not found/);
});
test('receipts allow unpaid tickets without changing recorded payment status', () => {
    assert.equal(select(['a', 'b'], 'Receipt').length, 2);
    const unpaid = [{ ...tickets[0], paid: false }];
    assert.equal(select(['a'], 'Receipt', {}, unpaid, ['OUT'])[0].paid, false);
    assert.equal(unpaid[0].paid, false);
    assert.throws(() => select(['a'], 'Receipt', { a: 10 }), /adjustments/);
});
test('receipt status displays Paid independently of recorded payment status', () => {
    const paid = t => t.paid === true;
    assert.deepEqual(receiptPaymentLabels([{ paid: false }], paid), { status: 'Paid', totalLabel: 'Voucher Total' });
    assert.deepEqual(receiptPaymentLabels([{ paid: true }, { paid: false }], paid), { status: 'Paid', totalLabel: 'Voucher Total' });
    assert.deepEqual(receiptPaymentLabels([{ paid: true }], paid), { status: 'Paid', totalLabel: 'Amount Received' });
});
test('rejects invalid totals and parses numeric database strings', () => {
    assert.throws(() => select(['a'], 'Invoice', { a: 'bad' }), /Invalid/);
    assert.throws(() => select(['a'], 'Invoice', { a: -200 }), /Invalid/);
    assert.equal(select(['a'], 'Invoice', {}, [{ ...tickets[0], net_amount: '100' }], ['OUT'])[0].net_amount, 100);
});
const source = readFileSync(new URL('../invoice.js', import.meta.url), 'utf8').replace(/^import .*;\s*$/gm, '').replace(/^export /gm, '');
const context = vm.createContext({ state: { allTickets: tickets }, formatDateToDMMMY: v => v, parseSheetDate: v => new Date(v), isFeeEntryRow: t => /\((?:fees|seat)\)$/i.test(t.name) || t.fee_category === 'seat', selectPassengerTickets, receiptPaymentLabels, filterTicketsForInvoice, isTicketPaid: t => t.paid === true });
vm.runInContext(source, context);
test('legacy mixed-PNR policy remains blocked; passenger groups remain separate', () => {
    assert.equal(context.analyzeInvoiceScenario(['OUT', 'BACK']).code, 'SCENARIO_4');
    const groups = context.buildInvoiceGroups(select(['a', 'b', 'c']), 'separate');
    assert.equal(groups.length, 2);
    assert.equal(groups[0].tickets.length, 2);
    assert.equal(groups[1].tickets.length, 1);
    const items = context.buildInvoiceLineItems(groups[0].tickets, 'separate');
    assert.equal(items.length, 2);
    assert.match(items[0].description, /PNR: OUT/);
    assert.match(items[1].description, /PNR: BACK/);
});

test('date change fees calculate correct rate, amount and total on invoice line items', () => {
    const feeTicket = {
        id: 'fee1',
        name: 'THAW ZIN BO (Fees)',
        booking_reference: '245442EA',
        departure: 'Heho',
        destination: 'Tachilek',
        departing_on: '2026-10-19',
        net_amount: 0,
        extra_fare: 0,
        sub_agent_fare: 0,
        date_change: 10000,
        airline: 'ManYadanarpon',
        paid: true
    };
    const mainTicket = {
        id: 't1',
        name: 'THAW ZIN BO',
        booking_reference: '245442EA',
        departure: 'Heho',
        destination: 'Tachilek',
        departing_on: '2026-10-15',
        net_amount: 580000,
        extra_fare: 0,
        sub_agent_fare: 0,
        date_change: 0,
        airline: 'ManYadanarpon',
        paid: true
    };
    const items = context.buildInvoiceLineItems([mainTicket, feeTicket], 'separate');
    assert.equal(items.length, 2);
    assert.equal(items[0].rate, 580000);
    assert.equal(items[0].amount, 580000);
    assert.match(items[1].description, /^Date Change Fee: /);
    assert.equal(items[1].rate, 10000);
    assert.equal(items[1].amount, 10000);
    const data = context.buildInvoiceDocumentData({ pnrs: ['245442EA'], tickets: [mainTicket, feeTicket] }, 'Invoice', { key: 'magical_land', displayName: 'Magical Land', logoUrl: '' }, '2026-10-09', 0, 1, 'separate');
    assert.equal(data.totalAmount, 590000);
});

test('analyzeInvoiceScenario normalizes PNR whitespace, casing and ticket.pnr variations (user LSKSJB scenario)', () => {
    const lsksjbPassengers = [
        { id: '1', name: 'THET HTOO ZIN', booking_reference: 'LSKSJB ', departure: 'Dawei', destination: 'Myeik', departing_on: '2026-11-19', net_amount: 450000, paid: false, airline: 'MNA' },
        { id: '2', name: 'HNIN HNIN KHAING', booking_reference: ' LSKSJB', departure: 'Dawei', destination: 'Myeik', departing_on: '2026-11-19', net_amount: 450000, paid: false, airline: 'MNA' },
        { id: '3', name: 'CHIT NAING WIN', booking_reference: 'lsksjb', departure: 'Dawei', destination: 'Myeik', departing_on: '2026-11-19', net_amount: 450000, paid: false, airline: 'MNA' },
        { id: '4', name: 'HTWE HTWE ZAW', pnr: 'LSKSJB', departure: 'Dawei', destination: 'Myeik', departing_on: '2026-11-19', net_amount: 450000, paid: false, airline: 'MNA' },
        { id: '5', name: 'LIN HTET OO', booking_reference: 'LSKSJB', departure: 'Dawei', destination: 'Myeik', departing_on: '2026-11-19', net_amount: 450000, paid: false, airline: 'MNA' },
        { id: '6', name: 'SAN NWAY', booking_reference: 'LSKSJB\t', departure: 'Dawei', destination: 'Myeik', departing_on: '2026-11-19', net_amount: 450000, paid: false, airline: 'MNA' }
    ];

    context.state.allTickets = lsksjbPassengers;

    // Test with lowercase and whitespace in input
    const scenario = context.analyzeInvoiceScenario(['  lsksjb  ']);
    assert.equal(scenario.type, 'CHOICE');
    assert.equal(scenario.code, 'SCENARIO_1');
    assert.equal(scenario.canChoose, true);

    // Test invoice groups generation
    const groups = context.buildInvoiceGroups(lsksjbPassengers, 'combined');
    assert.equal(groups.length, 1);
    assert.equal(groups[0].pnrs.length, 1);
    assert.equal(groups[0].pnrs[0], 'LSKSJB');

    // Restore state.allTickets
    context.state.allTickets = tickets;
});

test('filterTicketsForInvoice excludes date change / fee rows and supports single-route selection', () => {
    const isFee = t => /\((?:fees|seat)\)$/i.test(t.name) || t.fee_category === 'seat';
    const sample = [
        { id: 'out1', name: 'AUNG AUNG', booking_reference: '1TJB06', departure: 'Yangon', destination: 'Bangkok', departing_on: '2026-12-22', net_amount: 500000, extra_fare: 20000, sub_agent_fare: 0, date_change: 15000, airline: 'MAI', paid: true },
        { id: 'ret1', name: 'AUNG AUNG', booking_reference: '1TJB06', departure: 'Bangkok', destination: 'Yangon', departing_on: '2026-12-28', net_amount: 480000, extra_fare: 20000, sub_agent_fare: 0, date_change: 0, airline: 'MAI', paid: true },
        { id: 'fee1', name: 'AUNG AUNG (Fees)', booking_reference: '1TJB06', departure: 'Yangon', destination: 'Bangkok', departing_on: '2026-12-22', net_amount: 0, extra_fare: 10000, sub_agent_fare: 0, date_change: 75000, airline: 'MAI', paid: true }
    ];

    // 1. Exclude fees mode: drops fee1 AND zeroes inline date_change (15000 -> 0) on out1
    const routeOnly = filterTicketsForInvoice(sample, { excludeFees: true }, isFee);
    assert.deepEqual(routeOnly.map(t => t.id), ['out1', 'ret1']);
    assert.equal(routeOnly[0].date_change, 0);
    const itemsRouteOnly = context.buildInvoiceLineItems(routeOnly, 'combined');
    assert.equal(itemsRouteOnly.length, 2);
    assert.equal(itemsRouteOnly[0].amount, 520000); // 500k + 20k, without 15k inline date_change or 85k fee1

    // 2. Single-route receipt: exclude ret1 + fee1 via per-item checkboxes
    const singleRoute = filterTicketsForInvoice(sample, { excludeFees: true, excludedIds: new Set(['ret1', 'fee1']) }, isFee);
    assert.deepEqual(singleRoute.map(t => t.id), ['out1']);
    const docData = context.buildInvoiceDocumentData(
        { pnrs: ['1TJB06'], tickets: singleRoute, clientName: 'AUNG AUNG' },
        'Receipt',
        { key: 'ocean', displayName: 'Ocean', logoUrl: '' },
        '2026-12-20',
        0,
        1,
        'combined'
    );
    assert.equal(docData.lineItems.length, 1);
    assert.equal(docData.totalAmount, 520000);

    // 3. analyzeInvoiceScenario returns friendly ERROR if everything is excluded
    context.state.allTickets = [sample[2]]; // fee-only PNR
    const errScenario = context.analyzeInvoiceScenario(['1TJB06'], { excludeFees: true });
    assert.equal(errScenario.type, 'ERROR');
    assert.match(errScenario.message, /No routes or items remaining/);
    context.state.allTickets = tickets;
});


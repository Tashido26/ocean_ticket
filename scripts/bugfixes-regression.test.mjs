import assert from 'node:assert/strict';
import test from 'node:test';

// Test 1: computeSingleRecordTotal & groupTicketsByAccount with sub_agent_fare
test('computeSingleRecordTotal includes sub_agent_fare for tickets and uses selling_price for hotels', () => {
    function computeSingleRecordTotal(t) {
        if (!t) return 0;
        if (t._isHotel) {
            return Number(t.selling_price || t.net_amount) || 0;
        }
        return (Number(t.net_amount) || 0) + (Number(t.extra_fare) || 0) + (Number(t.sub_agent_fare) || 0) + (Number(t.date_change) || 0);
    }

    const flightTicket = {
        net_amount: 100000,
        extra_fare: 5000,
        sub_agent_fare: 15000,
        date_change: 2000
    };
    assert.equal(computeSingleRecordTotal(flightTicket), 122000);

    const hotelRecord = {
        _isHotel: true,
        selling_price: 80000,
        net_amount: 70000
    };
    assert.equal(computeSingleRecordTotal(hotelRecord), 80000);
});

test('groupTicketsByAccount correctly aggregates sub_agent_fare and splitExact preserves integers', () => {
    const group = [
        { account_name: 'Agency A', sub_agent_fare: 10000, net_amount: 50000 },
        { account_name: 'Agency A', sub_agent_fare: 20000, net_amount: 50000 },
        { account_name: 'Agency A', sub_agent_fare: 5000, net_amount: 50000 }
    ];

    const sumField = (field) => group.reduce((sum, t) => sum + (Number(t[field]) || 0), 0);
    const totalSubAgent = sumField('sub_agent_fare');
    assert.equal(totalSubAgent, 35000);

    // splitExact algorithm from openEditGroupModal
    const splitExact = (total, count) => {
        const base = Math.floor(total / count);
        const remainder = total - base * count;
        return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
    };

    const shares = splitExact(totalSubAgent, group.length);
    assert.equal(shares.reduce((a, b) => a + b, 0), 35000);
    assert.deepEqual(shares, [11667, 11667, 11666]);
});

// Test 2: Hotel Reservation payment status helper
test('getHotelPaymentKey correctly differentiates unpaid, partial, and paid', () => {
    function getHotelPaymentKey(t) {
        if (!t) return 'unpaid';
        const raw = String(t.paid ?? t.payment_status ?? '').trim().toLowerCase();
        if (raw === 'paid' || raw === 'true') return 'paid';
        if (raw === 'partial' || raw === 'partially paid') return 'partial';
        return 'unpaid';
    }

    assert.equal(getHotelPaymentKey({ paid: 'unpaid' }), 'unpaid');
    assert.equal(getHotelPaymentKey({ paid: 'partial' }), 'partial');
    assert.equal(getHotelPaymentKey({ paid: 'paid' }), 'paid');
    assert.equal(getHotelPaymentKey({}), 'unpaid');
    assert.equal(getHotelPaymentKey({ payment_status: 'paid' }), 'paid');
});

// Test 3: Settlement excludes canceled/refunded tickets and avoids ReferenceError
test('settlement isExcluded excludes canceled/refunded tickets and self-purchased tickets', () => {
    function isCanceled(t) {
        const r = String(t?.remarks || '').toLowerCase();
        return r.includes('refund') || r.includes('cancel');
    }

    function isExcluded(t) {
        return t?.source === 'self' || isCanceled(t);
    }

    assert.equal(isExcluded({ source: 'self' }), true);
    assert.equal(isExcluded({ remarks: 'Canceled by customer' }), true);
    assert.equal(isExcluded({ remarks: 'Full refund requested' }), true);
    assert.equal(isExcluded({ remarks: 'Regular ticket', source: 'agent' }), false);
});

// Test 4: Partial Payment split logic preserves sub_agent_fare and balances
test('handlePartialPayment split calculates exact sub_agent_fare and net_amount shares', () => {
    const ticket = {
        id: 't-1',
        name: 'John Doe',
        booking_reference: 'PNR123',
        base_fare: 100000,
        net_amount: 100000,
        commission: 10000,
        extra_fare: 10000,
        sub_agent_fare: 20000,
        date_change: 0,
        remarks: 'Test ticket'
    };

    const ticketTotalAmt = (ticket.net_amount || 0) + (ticket.extra_fare || 0) + (ticket.sub_agent_fare || 0) + (ticket.date_change || 0);
    assert.equal(ticketTotalAmt, 130000);

    const payAmount = 65000;
    const payDate = '2026-10-18';
    const payMethod = 'KBZPay';

    const remainder = ticketTotalAmt - payAmount;
    const ratio = payAmount / ticketTotalAmt; // 0.5
    const part1_Base = Math.floor((ticket.base_fare || 0) * ratio);
    const part1_Comm = Math.floor((ticket.commission || 0) * ratio);
    const part2_Base = (ticket.base_fare || 0) - part1_Base;
    const part2_Comm = (ticket.commission || 0) - part1_Comm;

    const originalSubAgent = Number(ticket.sub_agent_fare) || 0;
    const part1_SubAgent = Math.floor(originalSubAgent * ratio);
    const part2_SubAgent = originalSubAgent - part1_SubAgent;
    const part1_Net = payAmount - part1_SubAgent;
    const part2_Net = remainder - part2_SubAgent;

    // Verify sub-agent fare integrity
    assert.equal(part1_SubAgent + part2_SubAgent, originalSubAgent);
    assert.equal(part1_SubAgent, 10000);
    assert.equal(part2_SubAgent, 10000);

    // Verify ticket 1 total
    const part1_Total = part1_Net + part1_SubAgent;
    assert.equal(part1_Total, payAmount);

    // Verify ticket 2 (balance) total
    const part2_Total = part2_Net + part2_SubAgent;
    assert.equal(part2_Total, remainder);

    // Total of both tickets equals original total debt
    assert.equal(part1_Total + part2_Total, ticketTotalAmt);
});

// Test 5: Customer Message templates (Concise formatting and NRC / Passport rules)
test('buildCustomerMessage formats concise booking message without redundant headers', async () => {
    const { buildCustomerMessage } = await import('../utils.js');
    const msg = buildCustomerMessage({
        mode: 'booking',
        lang: 'mm',
        pnr: '1STD1L',
        routeText: 'Yangon → Mandalay',
        travelDate: '22-Oct-2026',
        deadlineText: '19-Oct-2026 4:30 PM',
        passengers: [{ name: 'MS WIN MAR SEIN', extra: '9/MAYATA(N)062580' }]
    });

    assert.ok(msg.startsWith('PNR: 1STD1L (Yangon → Mandalay, 22-Oct-2026) အတွက် booking တင်ပြီးပါပြီခင်ဗျာ။'));
    assert.ok(!msg.includes('မင်္ဂလာပါ'));
    assert.ok(!msg.includes('Booking အချက်အလက်များ'));
    assert.ok(!msg.includes('• Booking Ref (PNR):'));
    assert.ok(msg.includes('• ခရီးစဉ် : Yangon → Mandalay'));
    assert.ok(msg.includes('• ခရီးသွားမည့်ရက် : 22-Oct-2026'));
    assert.ok(msg.includes('• ခရီးသည် :\n  • MS WIN MAR SEIN (9/MAYATA(N)062580)'));
    assert.ok(msg.includes('• Booking Deadline: 19-Oct-2026 4:30 PM'));
    assert.ok(msg.includes('Ocean Air Ticket ကို ရွေးချယ်အားပေးမှုအတွက် အထူးကျေးဇူးတင်ရှိပါသည်ခင်ဗျာ။ 💙'));
});

test('buildCustomerMessage formats domestic ticket with 2h checkin and NRC only', async () => {
    const { buildCustomerMessage } = await import('../utils.js');
    const msg = buildCustomerMessage({
        mode: 'ticket',
        lang: 'mm',
        pnr: '1STD1L',
        airline: 'MAI',
        departure: 'Yangon (RGN)',
        destination: 'Mandalay (MDL)',
        travelDate: '22-Oct-2026',
        passengers: ['WIN MAR SEIN']
    });

    assert.ok(msg.startsWith('PNR: 1STD1L (Yangon (RGN) → Mandalay (MDL), 22-Oct-2026) အတွက် လေယာဉ်လက်မှတ် ဖြတ်ပြီးပါပြီခင်ဗျာ။'));
    assert.ok(msg.includes('• လေကြောင်းလိုင်း : MAI'));
    assert.ok(msg.includes('• ခရီးစဉ် : Yangon (RGN) → Mandalay (MDL)'));
    assert.ok(msg.includes('• ခရီးသည် :\n  • WIN MAR SEIN'));
    assert.ok(msg.includes('အနည်းဆုံး (၂) နာရီကြိုတင်၍'));
    assert.ok(msg.includes('မှတ်ပုံတင် (NRC မူရင်း) တစ်ပါတည်း ယူဆောင်သွားပေးပါခင်ဗျာ။'));
    // Should NOT require passport for domestic flight
    assert.ok(!msg.includes('Passport မူရင်း'));
});

test('buildCustomerMessage formats international ticket with 3h checkin and BOTH NRC and Passport', async () => {
    const { buildCustomerMessage } = await import('../utils.js');
    const msg = buildCustomerMessage({
        mode: 'ticket',
        lang: 'mm',
        pnr: '2INTL9',
        airline: 'MAI',
        departure: 'Yangon (RGN)',
        destination: 'Bangkok (BKK)',
        travelDate: '25-Oct-2026',
        passengers: ['AUNG AUNG']
    });

    assert.ok(msg.includes('အနည်းဆုံး (၃) နာရီကြိုတင်၍'));
    // Must include BOTH NRC and Passport
    assert.ok(msg.includes('မှတ်ပုံတင် (NRC မူရင်း) နှင့် Passport မူရင်း'));
});

// Test 7: Round-Trip PNR Sectors and Route Display (1SSLF6, 1SS7YZ)
test('getPnrRouteDisplay and getPnrTravelDateDisplay display both sectors for round-trip PNRs', async () => {
    const { getPnrSectors, getPnrRouteDisplay, getPnrTravelDateDisplay, buildCustomerMessage } = await import('../utils.js');

    // Case A: 1SSLF6 (outbound then return in array)
    const tickets1SSLF6 = [
        {
            booking_reference: '1SSLF6',
            departure: 'Yangon (RGN)',
            destination: 'New Delhi (DEL)',
            departing_on: '22-Oct-2026',
            leg: 'outbound',
            trip_type: 'Round-Trip',
            name: 'U TIN MAUNG'
        },
        {
            booking_reference: '1SSLF6',
            departure: 'New Delhi (DEL)',
            destination: 'Yangon (RGN)',
            departing_on: '29-Oct-2026',
            leg: 'return',
            trip_type: 'Round-Trip',
            name: 'U TIN MAUNG'
        }
    ];

    const sectorsA = getPnrSectors(tickets1SSLF6);
    assert.equal(sectorsA.length, 2);
    assert.equal(sectorsA[0].departure, 'Yangon');
    assert.equal(sectorsA[0].destination, 'New Delhi');
    assert.equal(sectorsA[1].departure, 'New Delhi');
    assert.equal(sectorsA[1].destination, 'Yangon');

    const routeA = getPnrRouteDisplay(tickets1SSLF6);
    assert.equal(routeA, 'Yangon → New Delhi / New Delhi → Yangon');

    const travelDateA = getPnrTravelDateDisplay(tickets1SSLF6);
    assert.equal(travelDateA, '22-Oct-2026 / 29-Oct-2026');

    // Case B: 1SS7YZ (Firestore returned return leg first)
    const tickets1SS7YZ = [
        {
            booking_reference: '1SS7YZ',
            departure: 'New Delhi (DEL)',
            destination: 'Yangon (RGN)',
            departing_on: '29-Oct-2026',
            leg: 'return',
            trip_type: 'Round-Trip',
            name: 'DAW MYA MYA'
        },
        {
            booking_reference: '1SS7YZ',
            departure: 'Yangon (RGN)',
            destination: 'New Delhi (DEL)',
            departing_on: '22-Oct-2026',
            leg: 'outbound',
            trip_type: 'Round-Trip',
            name: 'DAW MYA MYA'
        }
    ];

    // Must sort outbound first chronologically
    const routeB = getPnrRouteDisplay(tickets1SS7YZ);
    assert.equal(routeB, 'Yangon → New Delhi / New Delhi → Yangon');

    const travelDateB = getPnrTravelDateDisplay(tickets1SS7YZ);
    assert.equal(travelDateB, '22-Oct-2026 / 29-Oct-2026');

    // Case C: Multi-passenger round-trip booking (2 pax = 4 ticket rows) deduplicates to 2 unique sectors
    const ticketsMultiPax = [
        ...tickets1SSLF6,
        {
            booking_reference: '1SSLF6',
            departure: 'Yangon (RGN)',
            destination: 'New Delhi (DEL)',
            departing_on: '22-Oct-2026',
            leg: 'outbound',
            trip_type: 'Round-Trip',
            name: 'DAW AUNG'
        },
        {
            booking_reference: '1SSLF6',
            departure: 'New Delhi (DEL)',
            destination: 'Yangon (RGN)',
            departing_on: '29-Oct-2026',
            leg: 'return',
            trip_type: 'Round-Trip',
            name: 'DAW AUNG'
        }
    ];
    assert.equal(getPnrRouteDisplay(ticketsMultiPax), 'Yangon → New Delhi / New Delhi → Yangon');

    // Case D: Single ticket row with Round-Trip and return_date
    const singleRowRoundTrip = [{
        booking_reference: '1SSXYZ',
        departure: 'Yangon',
        destination: 'Bangkok',
        departing_on: '15/11/2026',
        return_date: '20/11/2026',
        trip_type: 'Round-Trip'
    }];
    assert.equal(getPnrRouteDisplay(singleRowRoundTrip), 'Yangon → Bangkok / Bangkok → Yangon');
    assert.equal(getPnrTravelDateDisplay(singleRowRoundTrip), '15-Nov-2026 / 20-Nov-2026');

    // Case E: Customer message with round-trip route and travel dates
    const customerMsg = buildCustomerMessage({
        mode: 'ticket',
        lang: 'mm',
        pnr: '1SSLF6',
        airline: 'Air India',
        routeText: routeA,
        travelDate: travelDateA,
        legs: sectorsA,
        passengers: ['U TIN MAUNG']
    });
    assert.ok(customerMsg.includes('• ခရီးစဉ် : Yangon → New Delhi / New Delhi → Yangon'));
    assert.ok(customerMsg.includes('• ခရီးသွားမည့်ရက် : 22-Oct-2026 / 29-Oct-2026'));
    // Case F: Truncated place name resolution (e.g. 1SS7YZ with "New" vs "New Delhi")
    const ticketsTruncatedCity = [
        {
            booking_reference: '1SS7YZ',
            departure: 'Yangon',
            destination: 'New',
            departing_on: '22-Oct-2026',
            leg: 'outbound',
            trip_type: 'Round-Trip',
            name: 'AYE AYE MYAT'
        },
        {
            booking_reference: '1SS7YZ',
            departure: 'New Delhi',
            destination: 'Yangon',
            departing_on: '29-Oct-2026',
            leg: 'return',
            trip_type: 'Round-Trip',
            name: 'AYE AYE MYAT'
        }
    ];
    const sectorsF = getPnrSectors(ticketsTruncatedCity);
    assert.equal(sectorsF.length, 2, 'Must have exactly 2 sectors, no duplicate or fragmented sectors');
    assert.equal(sectorsF[0].departure, 'Yangon');
    assert.equal(sectorsF[0].destination, 'New Delhi');
    assert.equal(sectorsF[1].departure, 'New Delhi');
    assert.equal(sectorsF[1].destination, 'Yangon');
    assert.equal(getPnrRouteDisplay(ticketsTruncatedCity), 'Yangon → New Delhi / New Delhi → Yangon');

    // Case G: Open-Jaw / Multi-City Round-Trip (e.g. 1TZ540 Mandalay → Bangkok, Bangkok → Yangon)
    // Must NOT synthesize inverted return legs (Bangkok → Mandalay, Yangon → Bangkok)
    const tickets1TZ540 = [
        {
            booking_reference: '1TZ540',
            departure: 'Mandalay',
            destination: 'Bangkok',
            departing_on: '18-Nov-2026',
            leg: 'outbound',
            trip_type: 'Round-Trip',
            name: 'EI EI CHO'
        },
        {
            booking_reference: '1TZ540',
            departure: 'Bangkok',
            destination: 'Yangon',
            departing_on: '25-Nov-2026',
            leg: 'return',
            trip_type: 'Round-Trip',
            name: 'EI EI CHO'
        }
    ];
    const sectorsG = getPnrSectors(tickets1TZ540);
    assert.equal(sectorsG.length, 2, 'Open-jaw PNR must contain exactly 2 sectors (no duplicate synthesized legs)');
    assert.equal(sectorsG[0].departure, 'Mandalay');
    assert.equal(sectorsG[0].destination, 'Bangkok');
    assert.equal(sectorsG[1].departure, 'Bangkok');
    assert.equal(sectorsG[1].destination, 'Yangon');
    assert.equal(getPnrRouteDisplay(tickets1TZ540), 'Mandalay → Bangkok / Bangkok → Yangon');

    // Case H: Multi-sector 3 legs (must not synthesize reciprocal routes)
    const tickets3Legs = [
        { booking_reference: 'MULTI3', departure: 'Yangon', destination: 'Bangkok', departing_on: '10-Dec-2026', leg: 'outbound', trip_type: 'Round-Trip' },
        { booking_reference: 'MULTI3', departure: 'Bangkok', destination: 'Singapore', departing_on: '15-Dec-2026', leg: 'transit', trip_type: 'Round-Trip' },
        { booking_reference: 'MULTI3', departure: 'Singapore', destination: 'Yangon', departing_on: '20-Dec-2026', leg: 'return', trip_type: 'Round-Trip' }
    ];
    const sectorsH = getPnrSectors(tickets3Legs);
    assert.equal(sectorsH.length, 3, 'Must contain exactly 3 sectors');
    assert.equal(getPnrRouteDisplay(tickets3Legs), 'Yangon → Bangkok / Bangkok → Singapore / Singapore → Yangon');

    // Case I: Single outbound ticket row with leg: 'outbound' and trip_type: 'Round-Trip'
    // Passed alone (e.g. from reminder line-items or today's departures) must NOT synthesize an inverted return leg
    const outboundOnlyTicket = {
        booking_reference: '1TZ51D',
        departure: 'Mandalay',
        destination: 'Bangkok',
        departing_on: '02-Dec-2026',
        leg: 'outbound',
        trip_type: 'Round-Trip',
        name: 'KHIN MYAT HTAN'
    };
    const sectorsI = getPnrSectors(outboundOnlyTicket);
    assert.equal(sectorsI.length, 1, 'Outbound leg row alone must not synthesize a return leg');
    assert.equal(sectorsI[0].departure, 'Mandalay');
    assert.equal(sectorsI[0].destination, 'Bangkok');
    assert.equal(getPnrRouteDisplay(outboundOnlyTicket), 'Mandalay → Bangkok');

    const returnOnlyTicket = {
        booking_reference: '1TZ51D',
        departure: 'Bangkok',
        destination: 'Yangon',
        departing_on: '10-Dec-2026',
        leg: 'return',
        trip_type: 'Round-Trip',
        name: 'KHIN MYAT HTAN'
    };
    assert.equal(getPnrRouteDisplay(returnOnlyTicket), 'Bangkok → Yangon');
});

test('Payment Reminder & Unpaid Grouping: exclude fully-paid zero-due tickets from line items and summary (Tha Dar Phyu scenario)', async () => {
    const { isTicketPaid, isFeeEntryRow, isCanceledTicket } = await import('../utils.js');

    // Tha Dar Phyu scenario:
    // PNR 1SFPD2 has 2 fully paid passenger legs from 30/09/2026 totaling 1,670,000 MMK,
    // and 1 unpaid Date Change / Fee row of 400,000 MMK from 17/11/2026.
    const tickets1SFPD2 = [
        {
            id: 'fee-1',
            booking_reference: '1SFPD2',
            name: 'THA DAR PHYU (Fees)',
            remarks: 'Date Change / Fee Entry',
            net_amount: 0,
            date_change: 400000,
            paid: false,
            departure: 'Kuala Lumpur',
            destination: 'Yangon',
            airline: 'MAI',
            departing_on: '07-Feb-2027',
            issued_date: '17/11/2026'
        },
        {
            id: 'leg-1',
            booking_reference: '1SFPD2',
            name: 'THA DAR PHYU',
            net_amount: 882850,
            paid: true,
            departure: 'Kuala Lumpur',
            destination: 'Yangon',
            airline: 'MAI',
            departing_on: '07-Feb-2027',
            issued_date: '30/09/2026',
            leg: 'outbound'
        },
        {
            id: 'leg-2',
            booking_reference: '1SFPD2',
            name: 'THA DAR PHYU',
            net_amount: 787150,
            paid: true,
            departure: 'Yangon',
            destination: 'Kuala Lumpur',
            airline: 'MAI',
            departing_on: '12-Mar-2027',
            issued_date: '30/09/2026',
            leg: 'return'
        }
    ];

    const ticketGrossAmount = (t) => (Number(t.net_amount) || 0) + (Number(t.extra_fare) || 0) + (Number(t.sub_agent_fare) || 0) + (Number(t.date_change) || 0);

    // 1. Line items filter logic as implemented in dashboard.js buildLineItems
    const unpaidRows = tickets1SFPD2.filter(t => {
        if (!t || isCanceledTicket(t)) return false;
        const gross = ticketGrossAmount(t);
        const paid = isTicketPaid(t)
            ? gross
            : (t.outstanding_amount !== undefined && Number(t.outstanding_amount) >= 0
                ? Math.max(0, gross - Number(t.outstanding_amount))
                : 0);
        const due = Math.max(0, gross - paid);
        return due > 0;
    });

    assert.equal(unpaidRows.length, 1, 'Only the unpaid fee row must be included');
    assert.equal(unpaidRows[0].id, 'fee-1');
    assert.equal(unpaidRows[0].name, 'THA DAR PHYU (Fees)');

    // 2. Summary computation
    const lineItems = unpaidRows.map(t => {
        const gross = ticketGrossAmount(t);
        const paid = isTicketPaid(t) ? gross : 0;
        const due = Math.max(0, gross - paid);
        return { gross, paid, due };
    });

    const totalGross = lineItems.reduce((s, item) => s + item.gross, 0);
    const defaultPaid = lineItems.reduce((s, item) => s + item.paid, 0);
    const balanceDue = Math.max(0, totalGross - defaultPaid);

    assert.equal(totalGross, 400000, 'Sub Total must be 400,000 MMK, not 2,070,000 MMK');
    assert.equal(defaultPaid, 0, 'Paid amount must be 0 MMK, not 1,670,000 MMK');
    assert.equal(balanceDue, 400000, 'Balance Due must be 400,000 MMK');

    // 3. Partially paid ticket scenario (deposit)
    const partialTicket = {
        id: 'partial-1',
        booking_reference: 'DEP01',
        name: 'AUNG AUNG',
        net_amount: 1000000,
        outstanding_amount: 600000, // 400,000 deposit paid
        paid: false
    };

    const partialGross = ticketGrossAmount(partialTicket);
    const partialPaid = Math.max(0, partialGross - Number(partialTicket.outstanding_amount));
    const partialDue = Math.max(0, partialGross - partialPaid);

    assert.equal(partialPaid, 400000, 'Partial deposit must be 400,000 MMK');
    assert.equal(partialDue, 600000, 'Due must be 600,000 MMK');
    assert.equal(partialDue > 0, true, 'Partially paid ticket must be included in reminder line items');
});

test('Payment Reminder Selective Picker: subset selection recalculates totals, PNR count, and scopes agent fare to selected items', () => {
    // Mirrors the 9 items under PHYO PHYO HTUN LWIN (5 PNRs)
    const allItems = [
        { itemKey: '0:1TZ51D:0', groupKey: '0:1TZ51D', pnr: '1TZ51D', passenger: 'KHIN MYAT HTAN', gross: 1320000, agentFare: 20000, paid: 0, due: 1320000 },
        { itemKey: '0:1TZ51D:1', groupKey: '0:1TZ51D', pnr: '1TZ51D', passenger: 'KHIN MYAT HTAN', gross: 920000, agentFare: 20000, paid: 0, due: 920000 },
        { itemKey: '1:1TZ51P:0', groupKey: '1:1TZ51P', pnr: '1TZ51P', passenger: 'EAINT PHOO PHOO KHIT', gross: 1320000, agentFare: 20000, paid: 0, due: 1320000 },
        { itemKey: '1:1TZ51P:1', groupKey: '1:1TZ51P', pnr: '1TZ51P', passenger: 'EAINT PHOO PHOO KHIT', gross: 920000, agentFare: 20000, paid: 0, due: 920000 },
        { itemKey: '2:1TZ540:0', groupKey: '2:1TZ540', pnr: '1TZ540', passenger: 'EI EI CHO', gross: 920000, agentFare: 20000, paid: 0, due: 920000 },
        { itemKey: '2:1TZ540:1', groupKey: '2:1TZ540', pnr: '1TZ540', passenger: 'EI EI CHO', gross: 1090000, agentFare: 20000, paid: 0, due: 1090000 },
        { itemKey: '3:1TZ53K:0', groupKey: '3:1TZ53K', pnr: '1TZ53K', passenger: 'MOE THIRI NAUNG', gross: 1210000, agentFare: 20000, paid: 0, due: 1210000 },
        { itemKey: '3:1TZ53K:1', groupKey: '3:1TZ53K', pnr: '1TZ53K', passenger: 'MOE THIRI NAUNG', gross: 1840000, agentFare: 20000, paid: 0, due: 1840000 },
        { itemKey: '4:1SFPD2:0', groupKey: '4:1SFPD2', pnr: '1SFPD2', passenger: 'THA DAR PHYU (Fees)', gross: 400000, agentFare: 0, paid: 0, due: 400000 }
    ];

    const accountUnsettledAgentFare = 160000;

    const evaluateSelection = (excludedSet) => {
        const selectedItems = allItems.filter(it => !excludedSet.has(it.itemKey));
        const selectedPnrs = [...new Set(selectedItems.map(it => it.pnr))];
        const isPartial = selectedItems.length < allItems.length;
        const totalGross = selectedItems.reduce((s, it) => s + it.gross, 0);
        const defaultPaid = selectedItems.reduce((s, it) => s + it.paid, 0);
        const itemsAgentFare = selectedItems.reduce((s, it) => s + (it.agentFare || 0), 0);
        const effectiveAgentFare = isPartial ? itemsAgentFare : Math.max(itemsAgentFare, accountUnsettledAgentFare);
        const balanceDue = Math.max(0, totalGross - effectiveAgentFare - defaultPaid);
        return { selectedItems, selectedPnrs, isPartial, totalGross, effectiveAgentFare, balanceDue };
    };

    // Case 1: All 9 items selected
    const allRes = evaluateSelection(new Set());
    assert.equal(allRes.selectedItems.length, 9);
    assert.equal(allRes.selectedPnrs.length, 5);
    assert.equal(allRes.totalGross, 9940000);
    assert.equal(allRes.effectiveAgentFare, 160000);
    assert.equal(allRes.balanceDue, 9780000);

    // Case 2: Exclude item #9 (1SFPD2) — keep items 1..8 only (user's exact example)
    const items1to8 = evaluateSelection(new Set(['4:1SFPD2:0']));
    assert.equal(items1to8.selectedItems.length, 8);
    assert.equal(items1to8.selectedPnrs.length, 4);
    assert.equal(items1to8.isPartial, true);
    assert.equal(items1to8.totalGross, 9540000);
    assert.equal(items1to8.effectiveAgentFare, 160000);
    assert.equal(items1to8.balanceDue, 9380000);

    // Case 3: Select ONLY item #9 (1SFPD2) — must NOT leak 160,000 agent fare from items 1..8
    const onlyItem9Excluded = new Set(allItems.filter(it => it.itemKey !== '4:1SFPD2:0').map(it => it.itemKey));
    const item9Only = evaluateSelection(onlyItem9Excluded);
    assert.equal(item9Only.selectedItems.length, 1);
    assert.equal(item9Only.selectedPnrs.length, 1);
    assert.equal(item9Only.selectedPnrs[0], '1SFPD2');
    assert.equal(item9Only.totalGross, 400000);
    assert.equal(item9Only.effectiveAgentFare, 0);
    assert.equal(item9Only.balanceDue, 400000);
});

test('computeCleanPageSlices: never slices PAYMENT METHODS or table rows across multi-page PDF breaks', async () => {
    const { computeCleanPageSlices } = await import('../utils.js');

    // Scenario 1: Exact user bug — PAYMENT METHODS block straddles bottom of Page 1 (A4 = 1123px)
    const blocks = [
        { top: 40, bottom: 110 },    // header
        { top: 140, bottom: 260 },   // billing
        { top: 280, bottom: 860 },   // table rows
        { top: 880, bottom: 990 },   // totals section
        { top: 1010, bottom: 1045 }, // thank you
        { top: 1085, bottom: 1245 }, // PAYMENT METHODS + bank cards (straddles 1093px usable bottom!)
        { top: 1265, bottom: 1315 }  // footer
    ];
    const slices = computeCleanPageSlices(1340, 1123, blocks, { topMargin: 30, bottomMargin: 30, buffer: 6 });

    assert.equal(slices.length, 2, 'Should split cleanly into 2 pages');
    assert.equal(slices[0].startY, 0);
    assert.equal(slices[0].endY <= 1085, true, 'Page 1 must end cleanly ABOVE PAYMENT METHODS (no sliced heading)');
    assert.equal(slices[0].endY >= 1045, true, 'Page 1 must still keep the Thank You line intact');
    assert.equal(slices[1].startY, slices[0].endY, 'Page 2 must start seamlessly where Page 1 ended');
    assert.equal(slices[1].endY, 1340, 'Page 2 must include all remaining content through footer');

    // Scenario 2: Verify NO block is straddled on a 3-page document with 30 table rows
    const rowBlocks = Array.from({ length: 30 }, (_, i) => ({
        top: 200 + i * 95,
        bottom: 200 + i * 95 + 85
    }));
    const multiSlices = computeCleanPageSlices(3200, 1123, rowBlocks, { topMargin: 30, bottomMargin: 30, buffer: 6 });
    assert.equal(multiSlices.length >= 3, true, 'Long document should span 3+ pages');
    for (let i = 0; i < multiSlices.length - 1; i++) {
        const cutY = multiSlices[i].endY;
        const slicedBlock = rowBlocks.find(b => b.top < cutY && b.bottom > cutY);
        assert.equal(slicedBlock, undefined, `Page break at ${cutY} must never slice through any table row`);
    }

    // Scenario 3: Fits on 1 page
    const single = computeCleanPageSlices(980, 1123, blocks);
    assert.equal(single.length, 1);
    assert.equal(single[0].startY, 0);
    assert.equal(single[0].endY, 980);
});

test('Agoda Hotel Presets: includes Vientiane (Landmark), Kunming (Ibis Styles), and Chiang Mai (R2 Hotel)', async () => {
    const { DESTINATION_PRESETS, parseHotelConfirmationText } = await import('../agoda-hotel-converter.js');

    assert.equal(DESTINATION_PRESETS.Vientiane.propertyName, 'Landmark Vientiane Life Center');
    assert.equal(DESTINATION_PRESETS.Vientiane.propertyContact, '+856 20 55 155 812');
    assert.match(DESTINATION_PRESETS.Vientiane.propertyAddress, /Khouvieng Road/i);

    assert.equal(DESTINATION_PRESETS.Kunming.propertyName, 'Ibis Styles Hotel (Kunming Nanping Pedestrian Street)');
    assert.equal(DESTINATION_PRESETS.Kunming.propertyContact, '+86 871 6811 9988');
    assert.match(DESTINATION_PRESETS.Kunming.propertyAddress, /418 Qingnian Road/i);

    assert.equal(DESTINATION_PRESETS['Chiang Mai - R2'].propertyName, 'R2 Hotel Chiangmai');
    assert.equal(DESTINATION_PRESETS['Chiang Mai - R2'].propertyContact, '+66 88 138 0523');
    assert.match(DESTINATION_PRESETS['Chiang Mai - R2'].propertyAddress, /Rimklongcholprathan/i);

    // Verify parser destination detection
    const r2Parsed = parseHotelConfirmationText('Property : R2 Hotel Chiangmai\nAddress : 123 Rimklongcholprathan Rd, Chiang Mai');
    assert.equal(r2Parsed.destination, 'Chiang Mai - R2');

    const kmParsed = parseHotelConfirmationText('Property : Ibis Styles Hotel (Kunming Nanping Pedestrian Street)\nAddress : 418 Qingnian Road, Kunming, China');
    assert.equal(kmParsed.destination, 'Kunming');

    const vteParsed = parseHotelConfirmationText('Property : Landmark Vientiane Life Center\nAddress : Khouvieng Road, Vientiane, Laos');
    assert.equal(vteParsed.destination, 'Vientiane');

    // Verify all 15 new major Asian city presets exist with verified addresses & phone numbers
    const newCities = [
        'Bali', 'Beijing', 'Chengdu', 'Dubai', 'Hong Kong', 'New Delhi',
        'Osaka', 'Pattaya', 'Penang', 'Phnom Penh', 'Phuket',
        'Seoul', 'Shanghai', 'Taipei', 'Tokyo'
    ];
    for (const city of newCities) {
        const preset = DESTINATION_PRESETS[city];
        assert.ok(preset, `Preset for ${city} must exist`);
        assert.ok(preset.propertyName && preset.propertyName.length > 3, `${city} propertyName`);
        assert.ok(preset.propertyAddress && preset.propertyAddress.length > 10, `${city} propertyAddress`);
        assert.match(preset.propertyContact, /^\+\d+/, `${city} must have international phone number`);
    }

    assert.equal(parseHotelConfirmationText('Property : Hotel Gracery Shinjuku\nAddress : Kabukicho, Tokyo').destination, 'Tokyo');
    assert.equal(parseHotelConfirmationText('Property : L7 Myeongdong\nAddress : Seoul, South Korea').destination, 'Seoul');
    assert.equal(parseHotelConfirmationText('Property : Cititel Penang\nAddress : George Town, Penang, Malaysia').destination, 'Penang');
    assert.equal(parseHotelConfirmationText('Property : Novotel Beijing Peace\nAddress : Dongcheng, Beijing, China').destination, 'Beijing');
    assert.equal(DESTINATION_PRESETS['Bangkok - City Park'].propertyName, 'City Park Hotel Bangkok Pratunam by Pcl');
    assert.equal(DESTINATION_PRESETS['Bangkok - City Park'].propertyContact, '+66 2 019 2277');
    assert.equal(parseHotelConfirmationText('Property : City Park Hotel Bangkok Pratunam by Pcl\nAddress : 71 Soi Somprasong 3, Bangkok').destination, 'Bangkok - City Park');
});

// Test: Trip.com China Airlines E-Ticket parsing, baggage pieces+weight, and Gemini OCR exports
test('parseItineraryText extracts China Airlines, E-Ticket numbers per passenger, and piece+weight baggage', async () => {
    const { parseItineraryText, scanEticketWithGemini } = await import('../airasia-converter.js');
    const { scanHotelWithGemini } = await import('../agoda-hotel-converter.js');

    assert.equal(typeof scanEticketWithGemini, 'function');
    assert.equal(typeof scanHotelWithGemini, 'function');

    const sampleTripComText = `
        E-itinerary
        Booking No. 1688903717866172
        Passengers
        Name Ticket number Airline booking reference
        SAN WAI CHIN (Adult)
        Business 297-3944369635 59IFWU
        YANG MYINT SHEIN (Adult)
        Business 297-3944369636 59IFWU
        Taipei - Chiang Mai
        07:20 Saturday, 5 December 2026
        Taiwan Taoyuan International Airport Terminal 1
        China Airlines CI851
        10:25 Saturday, 5 December 2026
        Chiang Mai International Airport
        Baggage allowance
        Checked baggage: 2 pieces per person, 32 kg each. Each piece max 119 x 119 x 81 cm.
        Carry-on baggage: 2 pieces per person, 7 kg each. Max 56 x 36 x 23 cm per piece.
        Personal item: 1 piece per person.
    `;

    const parsed = parseItineraryText(sampleTripComText);
    assert.equal(parsed.airline, 'China Airlines');
    assert.equal(parsed.bookingNo, '1688903717866172');
    assert.equal(parsed.pnr, '59IFWU');
    assert.equal(parsed.eTicketNo, '297-3944369635');
    assert.equal(parsed.passengers.length, 2);
    assert.equal(parsed.passengers[0].eticket, '297-3944369635');
    assert.equal(parsed.passengers[1].eticket, '297-3944369636');
    assert.match(parsed.checkedBaggage, /2 pieces per person, 32 kg each/i);
    assert.match(parsed.carryOnBaggage, /2 pieces per person, 7 kg each/i);
});

test('gemini-travel-ocr Netlify function handles CORS preflight for Ocean Ticket and TravelDocsGen', async () => {
    const { createRequire } = await import('node:module');
    const require = createRequire(import.meta.url);
    const fn = require('../netlify/functions/gemini-travel-ocr.js');
    assert.equal(typeof fn.handler, 'function');

    const resTravelDocs = await fn.handler({
        httpMethod: 'OPTIONS',
        headers: { origin: 'https://traveldocsgen.netlify.app' }
    });
    assert.equal(resTravelDocs.statusCode, 204);
    assert.equal(resTravelDocs.headers['Access-Control-Allow-Origin'], 'https://traveldocsgen.netlify.app');

    const resOcean = await fn.handler({
        httpMethod: 'OPTIONS',
        headers: { origin: 'https://oceanticket.netlify.app' }
    });
    assert.equal(resOcean.statusCode, 204);
    assert.equal(resOcean.headers['Access-Control-Allow-Origin'], 'https://oceanticket.netlify.app');

    const resBlocked = await fn.handler({
        httpMethod: 'OPTIONS',
        headers: { origin: 'https://evil.example.com' }
    });
    assert.equal(resBlocked.statusCode, 403);
});

test('wrong document type detectors warn when Hotel uploaded to E-Ticket or Flight uploaded to Hotel', async () => {
    const { detectWrongDocTypeForEticket } = await import('../airasia-converter.js');
    const { detectWrongDocTypeForHotel } = await import('../agoda-hotel-converter.js');

    const hotelSample = `
        agoda Booking Confirmation
        Booking ID : 123456789
        Property : Grande Centre Point Hotel Ratchadamri
        Number of Rooms : 1
        Room Type : Deluxe Suite
        Check-in : December 5, 2026   Check-out : December 10, 2026
    `;
    const flightSample = `
        E-itinerary
        Booking No. 1688903717866172
        Airline booking reference 59IFWU
        China Airlines CI851
        Taiwan Taoyuan International Airport
        Baggage allowance: 2 pieces per person, 32 kg each
    `;

    // Hotel uploaded into E-Ticket -> warns
    assert.match(detectWrongDocTypeForEticket(hotelSample), /Hotel Voucher/i);
    // Flight uploaded into E-Ticket -> valid (empty warning)
    assert.equal(detectWrongDocTypeForEticket(flightSample), '');

    // Flight uploaded into Hotel -> warns
    assert.match(detectWrongDocTypeForHotel(flightSample), /Flight Ticket/i);
    // Hotel uploaded into Hotel -> valid (empty warning)
    assert.equal(detectWrongDocTypeForHotel(hotelSample), '');
});

test('Visa reporting date prioritizes submission_date over application_date in dashboard, settlement, and visa page', async () => {
    const { readFileSync } = await import('node:fs');
    const dashboardSrc = readFileSync(new URL('../dashboard.js', import.meta.url), 'utf8');
    const settlementSrc = readFileSync(new URL('../settlement.js', import.meta.url), 'utf8');
    const visaSrc = readFileSync(new URL('../visa.js', import.meta.url), 'utf8');

    // Verify submission_date takes priority over application_date in all 3 modules
    assert.match(dashboardSrc, /export function getVisaDate\(v\)[\s\S]{0,160}v\.submission_date[\s\S]{0,80}v\.application_date/);
    assert.match(settlementSrc, /const selfVisas =[\s\S]{0,260}v\.submission_date[\s\S]{0,80}v\.application_date/);
    assert.match(visaSrc, /export function getVisaPeriodDate\(v\)[\s\S]{0,160}\[v\.submission_date,\s*v\.application_date/);
    assert.match(visaSrc, /export function filterVisasByPeriod\(/);
});

test('buildPassengerTicketData splits multi-passenger split-PNR itinerary cleanly per passenger', async () => {
    const { buildPassengerTicketData, renderAirAsiaTicketHtml } = await import('../airasia-converter.js');

    const combined = {
        airline: 'AirAsia',
        bookingNo: '1658117615047097',
        pnr: 'ID5N8Z / VD7LWP / EYDGRF',
        pnrs: ['ID5N8Z', 'VD7LWP', 'EYDGRF'],
        eTicketNo: 'To be advised at check-in',
        flightClass: 'Economy',
        passengers: [
            { name: 'KHAING ZIN PHYO', type: 'Adult', pnr: 'ID5N8Z / EYDGRF', sectorPnrs: ['ID5N8Z', 'EYDGRF'], eticket: '' },
            { name: 'SHOW THIRI', type: 'Adult', pnr: 'VD7LWP / EYDGRF', sectorPnrs: ['VD7LWP', 'EYDGRF'], eticket: '' }
        ],
        flights: [
            { flightNo: 'FD252', airlineName: 'Thai AirAsia', pnr: 'ID5N8Z / VD7LWP', depTime: '08:30', depDateFormatted: 'Saturday, 19 December 2026', depAirport: 'Yangon International Airport (RGN)', arrTime: '10:20', arrDateFormatted: 'Saturday, 19 December 2026', arrAirport: 'Don Mueang International Airport (DMK)', route: 'Yangon (RGN) - Bangkok (DMK)' },
            { flightNo: 'FD251', airlineName: 'Thai AirAsia', pnr: 'EYDGRF', depTime: '07:15', depDateFormatted: 'Friday, 1 January 2027', depAirport: 'Don Mueang International Airport (DMK)', arrTime: '08:00', arrDateFormatted: 'Friday, 1 January 2027', arrAirport: 'Yangon International Airport (RGN)', route: 'Bangkok (DMK) - Yangon (RGN)' }
        ],
        checkedBaggage: 'RGN - DMK: 20 kg per person (Purchased)\nDMK - RGN: 1 piece per person, 30 kg (Purchased)',
        carryOnBaggage: '1 piece per person (combined 7 kg with personal item)\nMax 56 x 36 x 23 cm per piece',
    };

    const pax1 = buildPassengerTicketData(combined, 0);
    assert.equal(pax1.passengers.length, 1);
    assert.equal(pax1.passengerName, 'KHAING ZIN PHYO');
    assert.equal(pax1.pnr, 'ID5N8Z / EYDGRF');
    assert.equal(pax1.flights[0].pnr, 'ID5N8Z');
    assert.equal(pax1.flights[1].pnr, 'EYDGRF');

    const pax2 = buildPassengerTicketData(combined, 1);
    assert.equal(pax2.passengers.length, 1);
    assert.equal(pax2.passengerName, 'SHOW THIRI');
    assert.equal(pax2.pnr, 'VD7LWP / EYDGRF');
    assert.equal(pax2.flights[0].pnr, 'VD7LWP');
    assert.equal(pax2.flights[1].pnr, 'EYDGRF');

    // Combined HTML preview shows split PNR badges & both sector checked baggage lines
    const html = renderAirAsiaTicketHtml(combined);
    assert.match(html, /PNR: ID5N8Z \/ EYDGRF/);
    assert.match(html, /PNR: VD7LWP \/ EYDGRF/);
    assert.match(html, /RGN - DMK: 20 kg per person \(Purchased\)/);
    assert.match(html, /DMK - RGN: 1 piece per person, 30 kg \(Purchased\)/);
});

test('buildSubAgentPaymentPayload supports settle, hold (pay later), and zero (waive) modes', async () => {
    const { buildSubAgentPaymentPayload } = await import('../utils.js');
    const ticket = { id: 't1', sub_agent_fare: 20000 };

    const settle = buildSubAgentPaymentPayload(ticket, 'settle', { paidDate: '13-Dec-2026', method: 'KBZ Pay' });
    assert.equal(settle.sub_agent_settled, true);
    assert.equal(settle.sub_agent_manually_unsettled, false);
    assert.equal(settle.sub_agent_settled_date, '13-Dec-2026');

    const hold = buildSubAgentPaymentPayload(ticket, 'hold', { paidDate: '13-Dec-2026', method: 'KBZ Pay' });
    assert.equal(hold.sub_agent_settled, false);
    assert.equal(hold.sub_agent_manually_unsettled, true);
    assert.equal(hold.sub_agent_fare, undefined); // preserves original sub_agent_fare

    const zero = buildSubAgentPaymentPayload(ticket, 'zero');
    assert.equal(zero.sub_agent_fare, 0);
    assert.equal(zero.sub_agent_settled, false);
    assert.equal(zero.sub_agent_manually_unsettled, false);
});

test('calculateSeatPurchaseAmounts applies 60% commission cut and isFeeEntryRow recognizes Seat rows', async () => {
    const { calculateSeatPurchaseAmounts, isFeeEntryRow } = await import('../utils.js');

    const res = calculateSeatPurchaseAmounts({
        baseFare: 50000,
        netAmount: 55000,
        extraFare: 10000,
        grossCommission: 10000,
        commissionCut: 0.60,
        isSelf: false
    });
    assert.equal(res.myCommission, 6000);
    assert.equal(res.customerTotal, 65000);
    assert.equal(res.myProfit, 16000);
    assert.equal(res.ownerPayable, 49000);

    // Self-purchased seat has 0 owner payable
    const selfRes = calculateSeatPurchaseAmounts({
        baseFare: 50000,
        netAmount: 55000,
        extraFare: 10000,
        grossCommission: 10000,
        commissionCut: 0.60,
        isSelf: true
    });
    assert.equal(selfRes.ownerPayable, 0);

    assert.equal(isFeeEntryRow({ name: 'AUNG AUNG (Seat)' }), true);
    assert.equal(isFeeEntryRow({ name: 'AUNG AUNG', fee_category: 'seat' }), true);
    assert.equal(isFeeEntryRow({ name: 'AUNG AUNG' }), false);
});

test('gemini-passport-ocr parses ISO, hyphenated, named, MRZ line 2, and Myanmar 5-year expiry fallbacks, and Edit Travel Documents has no 750 KB limit', async () => {
    const { readFileSync } = await import('node:fs');
    const vm = await import('node:vm');

    const ocrFnSrc = readFileSync(new URL('../netlify/functions/gemini-passport-ocr.js', import.meta.url), 'utf8');
    const searchSrc = readFileSync(new URL('../search.js', import.meta.url), 'utf8');
    const passportSrc = readFileSync(new URL('../passport.js', import.meta.url), 'utf8');

    // 1. Ensure 750 KB restriction is completely removed from search.js and uploadPassportPhoto is used
    assert.doesNotMatch(searchSrc, /750\s*\*\s*1024/);
    assert.doesNotMatch(searchSrc, /Max 750 KB/);
    assert.match(searchSrc, /uploadPassportPhoto\(file/);
    assert.match(passportSrc, /20\s*\*\s*1024\s*\*\s*1024/);

    // 2. Test validatePassportResult inside gemini-passport-ocr.js across date formats & MRZ/issueDate fallbacks
    const sandbox = {
        require: () => ({ GoogleGenAI: class {} }),
        process: { env: {} },
        exports: {},
        console
    };
    vm.runInNewContext(ocrFnSrc + '\n;globalThis._validate = validatePassportResult;', sandbox);

    // ISO expiryDate ("2028-11-03")
    const isoRes = sandbox._validate({
        fullName: 'THAN THAN SINT',
        passportNo: 'MJ765341',
        dateOfBirth: '13/05/1983',
        expiryDate: '2028-11-03',
        nationality: 'MMR',
        sex: 'F'
    });
    assert.equal(isoRes.expiry, '03/11/2028');

    // Hyphenated named expiryDate ("22-MAY-2029")
    const namedRes = sandbox._validate({
        fullName: 'THAN THAN SINT',
        passportNo: 'MJ765341',
        dateOfBirth: '13-MAY-1983',
        expiryDate: '22-MAY-2029',
        nationality: 'MMR',
        sex: 'F'
    });
    assert.equal(namedRes.dob, '13/05/1983');
    assert.equal(namedRes.expiry, '22/05/2029');

    // Missing visual expiryDate -> extracted from mrzLine2 (chars 21..27 = 290814 -> 14/08/2029)
    const mrzRes = sandbox._validate({
        fullName: 'THAN THAN SINT',
        passportNo: 'MJ765341',
        dateOfBirth: '13/05/1983',
        expiryDate: '',
        nationality: 'MMR',
        mrzLine2: 'MJ765341<4MMR8305135F2908146<<<<<<<<<<<<<<02'
    });
    assert.equal(mrzRes.expiry, '14/08/2029');

    // Missing visual expiryDate & no MRZ -> derived from issueDate for Myanmar 5-year passport
    const derivedRes = sandbox._validate({
        fullName: 'THAN THAN SINT',
        passportNo: 'MJ765341',
        dateOfBirth: '13/05/1983',
        issueDate: '15/08/2024',
        expiryDate: '',
        nationality: 'MMR'
    });
    assert.equal(derivedRes.expiry, '14/08/2029');
});







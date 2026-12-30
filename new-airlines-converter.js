import { loadDocumentLibraries } from './document-libraries.js';
import {
    CHINA_EASTERN_LOGO_DATA_URL,
    VIETNAM_AIRLINES_LOGO_DATA_URL,
    CATHAY_PACIFIC_LOGO_DATA_URL,
    HONG_KONG_AIRLINES_LOGO_DATA_URL,
    HK_EXPRESS_LOGO_DATA_URL,
    AIR_CHINA_LOGO_DATA_URL,
    CHINA_SOUTHERN_LOGO_DATA_URL
} from './new-airlines-logos.js';
import {
    resolveAirportName,
    splitCityAndAirport,
    formatPassengerName,
    generateRandomSeat
} from './china-airlines-parser.mjs';

/**
 * Get guaranteed logo Data URL for HTML preview and PDF export
 */
export async function getNewAirlineLogoDataUrl(airline) {
    if (/Air China|\bCA\b/i.test(airline || '')) return AIR_CHINA_LOGO_DATA_URL;
    if (/China Southern|\bCZ\b/i.test(airline || '')) return CHINA_SOUTHERN_LOGO_DATA_URL;
    if (/China Eastern/i.test(airline || '')) return CHINA_EASTERN_LOGO_DATA_URL;
    if (/Vietnam/i.test(airline || '')) return VIETNAM_AIRLINES_LOGO_DATA_URL;
    if (/Cathay/i.test(airline || '')) return CATHAY_PACIFIC_LOGO_DATA_URL;
    if (/Hong Kong Airlines/i.test(airline || '')) return HONG_KONG_AIRLINES_LOGO_DATA_URL;
    if (/HK Express/i.test(airline || '')) return HK_EXPRESS_LOGO_DATA_URL;
    return CHINA_EASTERN_LOGO_DATA_URL;
}

/**
 * HTML Escape Helper
 */
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Format passenger name ensuring NO (ADT) is attached anywhere
 */
function normalizePaxName(rawName) {
    const clean = formatPassengerName(rawName || 'PASSENGER / SAMPLE MR');
    return clean.replace(/\s*\((?:ADT|CHD|INF)\)$/i, '').trim();
}

/**
 * Format baggage string compactly for table cells (prevents overflow)
 * e.g. "30 kg per person\nDimensions of each piece cannot exceed..." -> "30 kg"
 */
function formatCompactBaggage(bagStr, defaultVal = '20 kg') {
    if (!bagStr || typeof bagStr !== 'string') return defaultVal;
    const clean = bagStr.split('\n')[0].trim();
    if (/(?:no\s*free\s*baggage|no\s*checked\s*baggage|no\s*baggage\s*allowance|(?<!\d)0\s*(?:kg|pcs?|pieces?)\b|\bnil\b|\bnone\b|\bnot\s*included\b)/i.test(clean)) {
        return 'No free baggage';
    }
    const m = clean.match(/(?:checked:\s*)?(\d+\s*(?:kg|kilos?|pc|pcs|pieces?)(?:\s*\([^)]+\))?)/i);
    if (m) {
        return m[1].replace(/checked:\s*/i, '').trim();
    }
    if (clean.length <= 15) return clean;
    return clean.substring(0, 15).trim();
}

/**
 * Resolve carry-on / cabin baggage weight dynamically from ticket data
 */
export function resolveCarryOnText(data, defaultWeight = '7kg') {
    if (!data) return defaultWeight;

    if (data.carryOnWeight) {
        const m = String(data.carryOnWeight).match(/(\d+)\s*kg/i);
        if (m) return `${m[1]}kg`;
    }

    if (data.carryOnBaggage) {
        const m = String(data.carryOnBaggage).match(/(\d+)\s*kg/i);
        if (m) return `${m[1]}kg`;
    }

    if (data.checkedBaggage) {
        const m = String(data.checkedBaggage).match(/Carry-on\s*:\s*(\d+)\s*kg/i);
        if (m) return `${m[1]}kg`;
    }

    if (data.flights && data.flights.length > 0) {
        for (const f of data.flights) {
            if (f && f.carryOn) {
                const m = String(f.carryOn).match(/(\d+)\s*kg/i);
                if (m) return `${m[1]}kg`;
            }
            if (f && f.baggage && /carry-on/i.test(f.baggage)) {
                const m = String(f.baggage).match(/(\d+)\s*kg/i);
                if (m) return `${m[1]}kg`;
            }
        }
    }

    return defaultWeight;
}

/**
 * Extract clean airport code e.g. 'TPE' from 'Taipei - Taoyuan (TPE)'
 */
function extractAirportCode(str) {
    if (!str) return '';
    const m = String(str).match(/\(([A-Z]{3})\)/);
    if (m) return m[1];
    const m2 = String(str).match(/\b([A-Z]{3})\b/);
    if (m2) return m2[1];
    return '';
}

/**
 * Extract clean city name
 */
function extractCityName(str) {
    if (!str) return '';
    const clean = String(str).trim();
    const dashIdx = clean.indexOf(' - ');
    if (dashIdx !== -1) {
        return clean.substring(0, dashIdx).trim();
    }
    const split = splitCityAndAirport(clean);
    return split.city || clean;
}

/**
 * Clean ASCII string for jsPDF (eliminates Unicode arrows, broken symbols)
 */
function toSafeAscii(str) {
    if (!str) return '';
    return String(str)
        .replace(/[➔➜➝→]/g, 'TO')
        .replace(/[✈]/g, '->')
        .replace(/[•●·]/g, '-')
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/[—–]/g, '-');
}

/**
 * Format a human-readable date compactly for airline ticket columns without overflowing
 * E.g., "Wednesday, 28 October 2026" -> "28 Oct 2026"
 */
function formatShortDate(dateStr) {
    if (!dateStr) return '';
    let clean = String(dateStr).trim();
    // Remove leading day of week like "Wednesday, " or "Wed, "
    clean = clean.replace(/^[A-Za-z]+day,\s*/i, '').replace(/^[A-Za-z]{3},\s*/i, '').trim();
    // Replace full month name with 3-letter abbreviation for clean ticket column layout
    const months = [
        ['January', 'Jan'], ['February', 'Feb'], ['March', 'Mar'], ['April', 'Apr'],
        ['May', 'May'], ['June', 'Jun'], ['July', 'Jul'], ['August', 'Aug'],
        ['September', 'Sep'], ['October', 'Oct'], ['November', 'Nov'], ['December', 'Dec']
    ];
    for (const [full, short] of months) {
        clean = clean.replace(new RegExp(`\\b${full}\\b`, 'i'), short);
    }
    return clean;
}

/**
 * Format terminal cleanly to prevent duplicate 'T' (e.g. "Terminal 1" -> "T1", "1" -> "T1", "T1" -> "T1")
 */
function formatTerminalDisplay(term) {
    if (!term) return '';
    const clean = String(term).trim();
    if (!clean) return '';
    if (/^terminal\s*(\w+)/i.test(clean)) {
        return `T${clean.replace(/^terminal\s*/i, '').trim()}`;
    }
    if (/^t\s*(\w+)/i.test(clean)) {
        return `T${clean.replace(/^t\s*/i, '').trim()}`;
    }
    if (/^\d+[A-Z]?$/i.test(clean)) {
        return `T${clean}`;
    }
    return clean;
}

/**
 * Normalize flight sectors for rendering
 */
function prepareFlightList(data, defaultAirlineName, defaultFlightNo, defaultAircraft) {
    const flights = (data.flights && data.flights.length > 0)
        ? data.flights
        : [{
            flightNo: data.flightNo || defaultFlightNo,
            airlineName: data.airlineName || defaultAirlineName,
            depTime: data.depTime || '09:00',
            depDateFormatted: data.depDateFormatted || 'Saturday, 1 Nov 2026',
            depAirport: data.depAirport || 'Yangon - Mingaladon (RGN)',
            depTerminal: data.depTerminal || 'Terminal 1',
            arrTime: data.arrTime || '14:30',
            arrDateFormatted: data.arrDateFormatted || 'Saturday, 1 Nov 2026',
            arrAirport: data.arrAirport || 'Bangkok - Suvarnabhumi (BKK)',
            arrTerminal: data.arrTerminal || 'Terminal 1',
            route: data.route || 'RGN - BKK',
            duration: data.duration || '2h 30min, Non-Stop',
            aircraft: data.aircraft || defaultAircraft,
            flightClass: data.flightClass || 'Economy (Y)',
            seat: data.seat || ''
        }];

    return flights.map(fl => {
        const fromCode = extractAirportCode(fl.depAirport) || 'RGN';
        const toCode = extractAirportCode(fl.arrAirport) || 'BKK';
        const depCity = extractCityName(fl.depAirport) || 'YANGON';
        const arrCity = extractCityName(fl.arrAirport) || 'BANGKOK';
        const seat = fl.seat || data.seat || generateRandomSeat();
        const depDateShort = formatShortDate(fl.depDateFormatted);
        const arrDateShort = formatShortDate(fl.arrDateFormatted || fl.depDateFormatted);
        const depTerminalDisplay = formatTerminalDisplay(fl.depTerminal || 'Terminal 1');
        const arrTerminalDisplay = formatTerminalDisplay(fl.arrTerminal || 'Terminal 1');
        return {
            ...fl,
            fromCode,
            toCode,
            depCity,
            arrCity,
            seat,
            depDateShort,
            arrDateShort,
            depTerminal: fl.depTerminal || 'Terminal 1',
            arrTerminal: fl.arrTerminal || 'Terminal 1',
            depTerminalDisplay,
            arrTerminalDisplay
        };
    });
}

/**
 * Prepare passenger list ensuring NO (ADT)
 */
function preparePaxList(data) {
    if (data.passengers && data.passengers.length > 0) {
        return data.passengers.map(p => ({
            name: normalizePaxName(p.name),
            type: p.type || 'Adult',
            seat: p.seat || data.seat || generateRandomSeat()
        }));
    }
    return [{
        name: normalizePaxName(data.passengerName),
        type: data.passengerType || 'Adult',
        seat: data.seat || generateRandomSeat()
    }];
}

/* ========================================================================= */
/* 1. CHINA EASTERN AIRLINES (MU / 781) - HTML & PDF                        */
/* ========================================================================= */

export function renderChinaEasternTicketHtml(data) {
    const logoSrc = CHINA_EASTERN_LOGO_DATA_URL;
    const pnr = (data.pnr || data.bookingNo || 'D8YUUK').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `781-${Math.floor(2000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'China Eastern Airlines', 'MU 562', 'Airbus A350-900');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '2PC (23kg)');
    const carryOnText = resolveCarryOnText(data, '7kg');

    return `
    <div class="airasia-ticket-wrapper" id="airAsiaTicketDocument" style="background:#ffffff; color:#2D3748; font-family:'Helvetica Neue', Helvetica, Arial, sans-serif; padding:32px 38px; border-radius:8px; box-shadow:0 2px 12px rgba(0,0,0,0.06); max-width:800px; margin:0 auto; box-sizing:border-box; line-height:1.4; -webkit-print-color-adjust:exact; print-color-adjust:exact;">
        
        <!-- Top Navy & Burgundy Brand Stripe -->
        <div style="height:3px; background:#0B2341; margin-bottom:18px;"></div>

        <!-- Header -->
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
            <div>
                <img src="${logoSrc}" alt="China Eastern Airlines" style="height:44px; max-width:240px; object-fit:contain; display:block;">
            </div>
            <div style="text-align:right;">
                <div style="font-size:17px; font-weight:800; color:#0B2341; letter-spacing:0.5px; text-transform:uppercase;">Passenger E-Ticket Receipt</div>
                <div style="font-size:11px; font-weight:700; color:#8B1E2D; letter-spacing:0.5px; margin-top:2px;">ELECTRONIC ITINERARY / PASSENGER RECEIPT</div>
                <div style="font-size:10px; color:#646E7D; margin-top:2px;">Issuing Carrier: CHINA EASTERN AIRLINES (MU - 781)</div>
            </div>
        </div>

        <!-- Booking Overview Table -->
        <table style="width:100%; border-collapse:collapse; background:#F8F9FB; border:1px solid #DAE0E9; font-size:11px; margin-bottom:20px;">
            <tr>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; width:18%; font-weight:700; color:#646E7D;">Passenger Name</td>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; width:32%; font-weight:700; color:#0B2341; font-size:12px;">${escapeHtml(paxList[0].name)}</td>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; width:18%; font-weight:700; color:#646E7D;">Booking Ref (PNR)</td>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; width:32%; font-weight:800; color:#0B2341; font-size:13px; letter-spacing:0.5px;">${escapeHtml(pnr)}</td>
            </tr>
            <tr>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; font-weight:700; color:#646E7D;">E-Ticket Number</td>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; font-weight:700; color:#2D3748;">${escapeHtml(ticketNo)}</td>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; font-weight:700; color:#646E7D;">Date of Issue</td>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; color:#2D3748;">${escapeHtml(issuedDate)}</td>
            </tr>
            <tr>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; font-weight:700; color:#646E7D;">Issuing Office / IATA</td>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; color:#2D3748;">CHINA EASTERN AIRLINES / 41300921</td>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; font-weight:700; color:#646E7D;">Booking Status</td>
                <td style="padding:7px 10px; border:1px solid #DAE0E9; font-weight:700; color:#166534;">Confirmed / OK</td>
            </tr>
        </table>

        <!-- Section: Flight Itinerary -->
        <div style="font-size:11.5px; font-weight:800; color:#0B2341; border-left:3px solid #8B1E2D; padding-left:8px; margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px;">
            Flight Itinerary
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:20px; border:1px solid #DAE0E9;">
            <thead>
                <tr style="background:#0B2341; color:#ffffff; text-align:left;">
                    <th style="padding:8px 10px; border:1px solid #0B2341; font-weight:700; width:13%;">FLIGHT</th>
                    <th style="padding:8px 10px; border:1px solid #0B2341; font-weight:700; width:19%;">DEPARTURE</th>
                    <th style="padding:8px 10px; border:1px solid #0B2341; font-weight:700; width:19%;">ARRIVAL</th>
                    <th style="padding:8px 10px; border:1px solid #0B2341; font-weight:700; width:16%;">CLASS</th>
                    <th style="padding:8px 10px; border:1px solid #0B2341; font-weight:700; text-align:center; width:8%;">SEAT</th>
                    <th style="padding:8px 10px; border:1px solid #0B2341; font-weight:700; width:16%;">BAGGAGE</th>
                    <th style="padding:8px 10px; border:1px solid #0B2341; font-weight:700; text-align:center; width:9%;">STATUS</th>
                </tr>
            </thead>
            <tbody>
                ${flights.map((fl, idx) => `
                <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#F8F9FB'};">
                    <td style="padding:8px 10px; border:1px solid #DAE0E9; vertical-align:top;">
                        <div style="font-weight:800; color:#0B2341; font-size:12px;">${escapeHtml(fl.flightNo)}</div>
                        <div style="font-size:9.5px; color:#646E7D; margin-top:2px;">China Eastern</div>
                        <div style="font-size:9.5px; color:#646E7D;">${escapeHtml(fl.aircraft || 'Airbus A350-900')}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE0E9; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748; font-size:11.5px;">${escapeHtml(fl.depCity)} (${escapeHtml(fl.fromCode)})</div>
                        <div style="font-size:10px; color:#646E7D; margin-top:2px;">${escapeHtml(fl.depDateShort || fl.depDateFormatted)}</div>
                        <div style="font-weight:700; color:#0B2341; font-size:12px;">${escapeHtml(fl.depTime)}${fl.depTerminalDisplay ? ` &nbsp;${escapeHtml(fl.depTerminalDisplay)}` : ''}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE0E9; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748; font-size:11.5px;">${escapeHtml(fl.arrCity)} (${escapeHtml(fl.toCode)})</div>
                        <div style="font-size:10px; color:#646E7D; margin-top:2px;">${escapeHtml(fl.arrDateShort || fl.arrDateFormatted || fl.depDateShort)}</div>
                        <div style="font-weight:700; color:#0B2341; font-size:12px;">${escapeHtml(fl.arrTime)}${fl.arrTerminalDisplay ? ` &nbsp;${escapeHtml(fl.arrTerminalDisplay)}` : ''}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE0E9; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748;">${escapeHtml(fl.flightClass || 'Economy (Y)')}</div>
                        ${fl.fareBasis ? `<div style="font-size:9.5px; color:#646E7D; margin-top:2px;">Fare: ${escapeHtml(fl.fareBasis)}</div>` : ''}
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE0E9; vertical-align:top; text-align:center;">
                        <span style="font-weight:700; color:#0B2341; font-size:11px;">${escapeHtml(fl.seat)}</span>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE0E9; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748;">${escapeHtml(checkedBag)}</div>
                        <div style="font-size:9.5px; color:#646E7D;">Carry-on: ${escapeHtml(carryOnText)}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE0E9; vertical-align:top; text-align:center;">
                        <span style="font-weight:800; color:#166534;">OK</span>
                    </td>
                </tr>
                `).join('')}
            </tbody>
        </table>

        <!-- Fare and Endorsements -->
        <table style="width:100%; border-collapse:collapse; background:#F8F9FB; border:1px solid #DAE0E9; font-size:10.5px; margin-bottom:18px;">
            <tr>
                <td style="padding:6px 10px; border:1px solid #DAE0E9; width:22%; font-weight:700; color:#646E7D;">Form of Payment</td>
                <td style="padding:6px 10px; border:1px solid #DAE0E9; width:28%; color:#2D3748;">ELECTRONIC TICKET / INVOICED</td>
                <td style="padding:6px 10px; border:1px solid #DAE0E9; width:22%; font-weight:700; color:#646E7D;">Total Amount</td>
                <td style="padding:6px 10px; border:1px solid #DAE0E9; width:28%; font-weight:800; color:#0B2341;">PAID / TAXES INCL</td>
            </tr>
            <tr>
                <td style="padding:6px 10px; border:1px solid #DAE0E9; font-weight:700; color:#646E7D;">Endorsements</td>
                <td colspan="3" style="padding:6px 10px; border:1px solid #DAE0E9; color:#646E7D; font-size:10px;">
                    NON-ENDORSABLE / REBOOKING RESTRICTIONS APPLY / SKYTEAM RECOGNIZED
                </td>
            </tr>
        </table>

        <!-- Notice & Legal Reminders -->
        <div style="background:#F8F9FB; border:1px solid #DAE0E9; border-radius:6px; padding:10px 14px; font-size:10px; color:#646E7D; line-height:1.5;">
            <div style="font-weight:800; color:#0B2341; margin-bottom:3px; text-transform:uppercase;">Notice & Travel Reminders</div>
            <div>- Check-in counters open 3 hours prior and close strictly 60 minutes before departure. Gate closes 20 minutes prior.</div>
            <div>- Passengers must present a valid government-issued photo ID / passport matching the electronic ticket name at check-in.</div>
            <div>- Checked baggage allowance as indicated above. Carry-on baggage: 1 piece (max ${escapeHtml(carryOnText)}, 55x40x20cm).</div>
        </div>

        <div style="text-align:center; font-size:9.5px; color:#8C959F; margin-top:14px;">
            China Eastern Airlines Co., Ltd. • Pudong International Airport, Shanghai, China • www.ceair.com
        </div>

    </div>
    `;
}

export async function generateChinaEasternPdfDoc(data) {
    await loadDocumentLibraries('pdf');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });

    const logoDataUrl = CHINA_EASTERN_LOGO_DATA_URL;
    const marginL = 40;
    const marginR = 555;
    const contentW = marginR - marginL; // 515 pt

    const NAVY = [11, 35, 65];     // #0B2341 (Professional Navy)
    const BURGUNDY = [139, 30, 45]; // #8B1E2D (Classic Deep Burgundy)
    const BORDER = [218, 224, 233];
    const BG_LIGHT = [248, 249, 251];
    const TEXT_DK = [45, 55, 72];
    const TEXT_MUT = [100, 110, 125];
    const GREEN = [22, 101, 52];

    const pnr = (data.pnr || data.bookingNo || 'D8YUUK').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `781-${Math.floor(2000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'China Eastern Airlines', 'MU 562', 'Airbus A350-900');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '2PC (23kg)');
    const carryOnText = resolveCarryOnText(data, '7kg');

    // Top Stripe
    doc.setFillColor(...NAVY);
    doc.rect(marginL, 30, contentW, 3, 'F');

    // Header Logo & Titles
    if (logoDataUrl) {
        try {
            doc.addImage(logoDataUrl, 'PNG', marginL, 42, 165, 40);
        } catch (e) {
            console.warn('Logo error:', e);
        }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...NAVY);
    doc.text('PASSENGER E-TICKET RECEIPT', marginR, 52, { align: 'right' });

    doc.setFontSize(9);
    doc.setTextColor(...BURGUNDY);
    doc.text('ELECTRONIC ITINERARY / PASSENGER RECEIPT', marginR, 65, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUT);
    doc.text('Issuing Carrier: CHINA EASTERN AIRLINES (MU - 781)', marginR, 77, { align: 'right' });

    let curY = 94;

    // Booking Details Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 60, 'FD');

    doc.line(marginL, curY + 20, marginR, curY + 20);
    doc.line(marginL, curY + 40, marginR, curY + 40);

    // Row 1
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUT);
    doc.text('Passenger Name:', marginL + 8, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(toSafeAscii(paxList[0].name), marginL + 95, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUT);
    doc.text('Booking Ref (PNR):', marginL + 280, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...NAVY);
    doc.text(toSafeAscii(pnr), marginL + 380, curY + 13);

    // Row 2
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUT);
    doc.text('E-Ticket Number:', marginL + 8, curY + 33);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(ticketNo), marginL + 95, curY + 33);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_MUT);
    doc.text('Date of Issue:', marginL + 280, curY + 33);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(issuedDate), marginL + 380, curY + 33);

    // Row 3
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_MUT);
    doc.text('Issuing Office:', marginL + 8, curY + 53);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text('CHINA EASTERN AIRLINES / 41300921', marginL + 95, curY + 53);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_MUT);
    doc.text('Booking Status:', marginL + 280, curY + 53);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...GREEN);
    doc.text('Confirmed / OK', marginL + 380, curY + 53);

    curY += 72;

    // Flight Itinerary Title
    doc.setFillColor(...BURGUNDY);
    doc.rect(marginL, curY, 3, 11, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text('FLIGHT ITINERARY', marginL + 8, curY + 9);

    curY += 15;

    // Flight Table Header
    doc.setFillColor(...NAVY);
    doc.rect(marginL, curY, contentW, 18, 'F');
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 18, 'D');

    // Column boundaries (515 pt total):
    // FLIGHT: 40..108 (68pt), DEPARTURE: 108..204 (96pt), ARRIVAL: 204..300 (96pt)
    // CLASS: 300..384 (84pt), SEAT: 384..420 (36pt), BAGGAGE: 420..510 (90pt), STATUS: 510..555 (45pt)
    const colDividers = [108, 204, 300, 384, 420, 510];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('FLIGHT', 40 + 6, curY + 12);
    doc.text('DEPARTURE', 108 + 6, curY + 12);
    doc.text('ARRIVAL', 204 + 6, curY + 12);
    doc.text('CLASS', 300 + 6, curY + 12);
    doc.text('SEAT', 384 + 18, curY + 12, { align: 'center' });
    doc.text('BAGGAGE', 420 + 6, curY + 12);
    doc.text('STATUS', 510 + 22.5, curY + 12, { align: 'center' });

    curY += 18;

    // Flight Rows
    const rowH = 48;
    flights.forEach((fl, idx) => {
        doc.setFillColor(idx % 2 === 0 ? 255 : BG_LIGHT[0], idx % 2 === 0 ? 255 : BG_LIGHT[1], idx % 2 === 0 ? 255 : BG_LIGHT[2]);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.8);
        doc.rect(marginL, curY, contentW, rowH, 'FD');

        // Draw vertical cell dividers so full table grid is preserved
        colDividers.forEach(x => {
            doc.line(x, curY, x, curY + rowH);
        });

        // Flight Column (40..108)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...NAVY);
        doc.text(toSafeAscii(fl.flightNo), 40 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text('China Eastern', 40 + 6, curY + 25);
        doc.text(toSafeAscii(fl.aircraft || 'Airbus A350'), 40 + 6, curY + 36);

        // Departure Column (108..204)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_DK);
        doc.text(`${toSafeAscii(fl.depCity)} (${toSafeAscii(fl.fromCode)})`, 108 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.depDateShort || fl.depDateFormatted || ''), 108 + 6, curY + 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...NAVY);
        const depTermText = fl.depTerminalDisplay ? `  ${fl.depTerminalDisplay}` : '';
        doc.text(`${toSafeAscii(fl.depTime)}${depTermText}`, 108 + 6, curY + 36);

        // Arrival Column (204..300)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_DK);
        doc.text(`${toSafeAscii(fl.arrCity)} (${toSafeAscii(fl.toCode)})`, 204 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.arrDateShort || fl.arrDateFormatted || fl.depDateShort || ''), 204 + 6, curY + 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...NAVY);
        const arrTermText = fl.arrTerminalDisplay ? `  ${fl.arrTerminalDisplay}` : '';
        doc.text(`${toSafeAscii(fl.arrTime)}${arrTermText}`, 204 + 6, curY + 36);

        // Class Column (300..384)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(fl.flightClass || 'Economy (Y)'), 300 + 6, curY + 16);

        if (fl.fareBasis) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.5);
            doc.setTextColor(...TEXT_MUT);
            doc.text(`Fare: ${toSafeAscii(fl.fareBasis)}`, 300 + 6, curY + 28);
        }

        // Seat Column (384..420)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...NAVY);
        doc.text(toSafeAscii(fl.seat), 384 + 18, curY + 24, { align: 'center' });

        // Baggage Column (420..510)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(checkedBag), 420 + 6, curY + 16);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`Carry-on: ${carryOnText}`, 420 + 6, curY + 28);

        // Status Column (510..555)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...GREEN);
        doc.text('OK', 510 + 22.5, curY + 24, { align: 'center' });

        curY += rowH;
    });

    curY += 12;

    // Payment Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 36, 'FD');
    doc.line(marginL, curY + 18, marginR, curY + 18);
    doc.line(marginL + 285, curY, marginL + 285, curY + 18); // Divider between Payment and Total Amount

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...TEXT_MUT);
    doc.text('Form of Payment:', marginL + 8, curY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text('ELECTRONIC TICKET / INVOICED', marginL + 95, curY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_MUT);
    doc.text('Total Amount:', marginL + 300, curY + 12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text('PAID / TAXES INCL', marginL + 380, curY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_MUT);
    doc.text('Endorsements:', marginL + 8, curY + 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUT);
    doc.text('NON-ENDORSABLE / REBOOKING RESTRICTIONS APPLY / SKYTEAM', marginL + 95, curY + 30);

    curY += 46;

    // Notice Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.rect(marginL, curY, contentW, 52, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...NAVY);
    doc.text('NOTICE & TRAVEL REMINDERS', marginL + 8, curY + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUT);
    doc.text('- Check-in counters open 3 hours prior and close strictly 60 minutes before departure. Gate closes 20 minutes prior.', marginL + 8, curY + 24);
    doc.text('- Passengers must present a valid government photo ID / passport matching the electronic ticket name at check-in.', marginL + 8, curY + 34);
    doc.text(`- Checked baggage allowance as indicated above. Carry-on baggage: 1 piece (max ${carryOnText}, 55x40x20cm).`, marginL + 8, curY + 44);

    curY += 66;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(140, 149, 159);
    doc.text(toSafeAscii('China Eastern Airlines Co., Ltd. - Pudong International Airport, Shanghai, China - www.ceair.com'), contentW / 2 + marginL, curY, { align: 'center' });

    return doc;
}

/* ========================================================================= */
/* 2. VIETNAM AIRLINES (VN / 738) - HTML & PDF                              */
/* ========================================================================= */

export function renderVietnamAirlinesTicketHtml(data) {
    const logoSrc = VIETNAM_AIRLINES_LOGO_DATA_URL;
    const pnr = (data.pnr || data.bookingNo || '64FFCC').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `738 ${Math.floor(2000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'Vietnam Airlines', 'VN 126', 'Boeing 787-9');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '1PC (23kg)');
    const carryOnText = resolveCarryOnText(data, '7kg');

    return `
    <div class="airasia-ticket-wrapper" id="airAsiaTicketDocument" style="background:#ffffff; color:#232D37; font-family:'Helvetica Neue', Helvetica, Arial, sans-serif; padding:32px 38px; border-radius:8px; box-shadow:0 2px 12px rgba(0,0,0,0.06); max-width:800px; margin:0 auto; box-sizing:border-box; line-height:1.4; -webkit-print-color-adjust:exact; print-color-adjust:exact;">
        
        <!-- Top Deep Teal Accent Bar -->
        <div style="height:3px; background:#004851; margin-bottom:18px;"></div>

        <!-- Header -->
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
            <div>
                <img src="${logoSrc}" alt="Vietnam Airlines" style="height:48px; max-width:240px; object-fit:contain; display:block;">
            </div>
            <div style="text-align:right;">
                <div style="font-size:17px; font-weight:800; color:#004851; letter-spacing:0.5px; text-transform:uppercase;">Electronic Ticket Receipt</div>
                <div style="font-size:11px; font-weight:700; color:#9C7A14; letter-spacing:0.5px; margin-top:2px;">VIETNAM AIRLINES - SKYTEAM MEMBER</div>
                <div style="font-size:10px; color:#5F6973; margin-top:2px;">Issuing Carrier: VIETNAM AIRLINES (VN - 738)</div>
            </div>
        </div>

        <!-- Booking Overview Table -->
        <table style="width:100%; border-collapse:collapse; background:#F5F9FA; border:1px solid #C3D7DB; font-size:11px; margin-bottom:20px;">
            <tr>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; width:20%; font-weight:700; color:#004851;">Passenger Name</td>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; width:30%; font-weight:700; color:#232D37; font-size:12px;">${escapeHtml(paxList[0].name)}</td>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; width:20%; font-weight:700; color:#004851;">Booking Ref (PNR)</td>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; width:30%; font-weight:800; color:#004851; font-size:13px; letter-spacing:0.5px;">${escapeHtml(pnr)}</td>
            </tr>
            <tr>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; font-weight:700; color:#004851;">Ticket Number</td>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; font-weight:700; color:#232D37;">${escapeHtml(ticketNo)}</td>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; font-weight:700; color:#004851;">Date of Issue</td>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; color:#232D37;">${escapeHtml(issuedDate)}</td>
            </tr>
            <tr>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; font-weight:700; color:#004851;">Issuing Office</td>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; color:#232D37;">VIETNAM AIRLINES OFFICIAL / AGENT</td>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; font-weight:700; color:#004851;">Status</td>
                <td style="padding:7px 10px; border:1px solid #C3D7DB; font-weight:700; color:#166534;">CONFIRMED / OK</td>
            </tr>
        </table>

        <!-- Section Title -->
        <div style="font-size:11.5px; font-weight:800; color:#004851; border-left:3px solid #9C7A14; padding-left:8px; margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px;">
            Flight Details & Itinerary
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:20px; border:1px solid #C3D7DB;">
            <thead>
                <tr style="background:#004851; color:#ffffff; text-align:left;">
                    <th style="padding:8px 10px; border:1px solid #004851; font-weight:700; width:13%;">FLIGHT</th>
                    <th style="padding:8px 10px; border:1px solid #004851; font-weight:700; width:19%;">DEPARTURE</th>
                    <th style="padding:8px 10px; border:1px solid #004851; font-weight:700; width:19%;">ARRIVAL</th>
                    <th style="padding:8px 10px; border:1px solid #004851; font-weight:700; width:16%;">CLASS</th>
                    <th style="padding:8px 10px; border:1px solid #004851; font-weight:700; text-align:center; width:8%;">SEAT</th>
                    <th style="padding:8px 10px; border:1px solid #004851; font-weight:700; width:16%;">BAGGAGE</th>
                    <th style="padding:8px 10px; border:1px solid #004851; font-weight:700; text-align:center; width:9%;">STATUS</th>
                </tr>
            </thead>
            <tbody>
                ${flights.map((fl, idx) => `
                <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#F5F9FA'};">
                    <td style="padding:8px 10px; border:1px solid #C3D7DB; vertical-align:top;">
                        <div style="font-weight:800; color:#004851; font-size:12px;">${escapeHtml(fl.flightNo)}</div>
                        <div style="font-size:9.5px; color:#5F6973; margin-top:2px;">Vietnam Airlines</div>
                        <div style="font-size:9.5px; color:#5F6973;">${escapeHtml(fl.aircraft || 'Boeing 787-9')}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #C3D7DB; vertical-align:top;">
                        <div style="font-weight:700; color:#232D37; font-size:11.5px;">${escapeHtml(fl.depCity)} (${escapeHtml(fl.fromCode)})</div>
                        <div style="font-size:10px; color:#5F6973; margin-top:2px;">${escapeHtml(fl.depDateShort || fl.depDateFormatted)}</div>
                        <div style="font-weight:700; color:#004851; font-size:12px;">${escapeHtml(fl.depTime)}${fl.depTerminalDisplay ? ` &nbsp;${escapeHtml(fl.depTerminalDisplay)}` : ''}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #C3D7DB; vertical-align:top;">
                        <div style="font-weight:700; color:#232D37; font-size:11.5px;">${escapeHtml(fl.arrCity)} (${escapeHtml(fl.toCode)})</div>
                        <div style="font-size:10px; color:#5F6973; margin-top:2px;">${escapeHtml(fl.arrDateShort || fl.arrDateFormatted || fl.depDateShort)}</div>
                        <div style="font-weight:700; color:#004851; font-size:12px;">${escapeHtml(fl.arrTime)}${fl.arrTerminalDisplay ? ` &nbsp;${escapeHtml(fl.arrTerminalDisplay)}` : ''}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #C3D7DB; vertical-align:top;">
                        <div style="font-weight:700; color:#232D37;">${escapeHtml(fl.flightClass || 'Economy Classic (K)')}</div>
                        ${fl.fareBasis ? `<div style="font-size:9.5px; color:#5F6973; margin-top:2px;">Fare: ${escapeHtml(fl.fareBasis)}</div>` : ''}
                    </td>
                    <td style="padding:8px 10px; border:1px solid #C3D7DB; vertical-align:top; text-align:center;">
                        <span style="font-weight:700; color:#004851; font-size:11px;">${escapeHtml(fl.seat)}</span>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #C3D7DB; vertical-align:top;">
                        <div style="font-weight:700; color:#232D37;">${escapeHtml(checkedBag)}</div>
                        <div style="font-size:9.5px; color:#5F6973;">Carry-on: ${escapeHtml(carryOnText)}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #C3D7DB; vertical-align:top; text-align:center;">
                        <span style="font-weight:800; color:#166534;">OK</span>
                    </td>
                </tr>
                `).join('')}
            </tbody>
        </table>

        <!-- Payment & Conditions Box -->
        <table style="width:100%; border-collapse:collapse; background:#F5F9FA; border:1px solid #C3D7DB; font-size:10.5px; margin-bottom:18px;">
            <tr>
                <td style="padding:6px 10px; border:1px solid #C3D7DB; width:22%; font-weight:700; color:#004851;">Payment</td>
                <td style="padding:6px 10px; border:1px solid #C3D7DB; width:28%; color:#232D37;">ELECTRONIC TICKET / PAID</td>
                <td style="padding:6px 10px; border:1px solid #C3D7DB; width:22%; font-weight:700; color:#004851;">Total Amount</td>
                <td style="padding:6px 10px; border:1px solid #C3D7DB; width:28%; font-weight:800; color:#004851;">INCLUDED / PAID IN FULL</td>
            </tr>
            <tr>
                <td style="padding:6px 10px; border:1px solid #C3D7DB; font-weight:700; color:#004851;">Conditions</td>
                <td colspan="3" style="padding:6px 10px; border:1px solid #C3D7DB; color:#5F6973; font-size:10px;">
                    NON-ENDORSABLE / REBOOKING APPLIES / LOTUSMILES ACCRUAL ELIGIBLE
                </td>
            </tr>
        </table>

        <!-- Check-in & Conditions Notice -->
        <div style="background:#F5F9FA; border:1px solid #C3D7DB; border-radius:6px; padding:10px 14px; font-size:10px; color:#5F6973; line-height:1.5;">
            <div style="font-weight:800; color:#004851; margin-bottom:3px; text-transform:uppercase;">Important Travel Information</div>
            <div>- Online check-in is available 24 hours to 1 hour before scheduled flight at www.vietnamairlines.com.</div>
            <div>- Check-in counters close 50 min before domestic flights and 60 min before international flights.</div>
            <div>- Free cabin baggage limit: 1 piece (max ${escapeHtml(carryOnText)}) + 1 small personal item.</div>
        </div>

        <div style="text-align:center; font-size:9.5px; color:#8C959F; margin-top:14px;">
            Vietnam Airlines JSC • 200 Nguyen Son, Long Bien, Hanoi, Vietnam • www.vietnamairlines.com
        </div>

    </div>
    `;
}

export async function generateVietnamAirlinesPdfDoc(data) {
    await loadDocumentLibraries('pdf');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });

    const logoDataUrl = VIETNAM_AIRLINES_LOGO_DATA_URL;
    const marginL = 40;
    const marginR = 555;
    const contentW = marginR - marginL; // 515 pt

    const TEAL = [0, 72, 81];      // #004851 (Deep Marine Teal)
    const GOLD = [156, 122, 20];   // #9C7A14 (Muted Antique Gold)
    const BORDER = [195, 215, 219];
    const BG_LIGHT = [245, 249, 250];
    const TEXT_DK = [35, 45, 55];
    const TEXT_MUT = [95, 105, 115];
    const GREEN = [22, 101, 52];

    const pnr = (data.pnr || data.bookingNo || '64FFCC').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `738 ${Math.floor(2000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'Vietnam Airlines', 'VN 126', 'Boeing 787-9');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '1PC (23kg)');
    const carryOnText = resolveCarryOnText(data, '7kg');

    // Top Teal Bar
    doc.setFillColor(...TEAL);
    doc.rect(marginL, 30, contentW, 3, 'F');

    // Header Logo & Titles
    if (logoDataUrl) {
        try {
            doc.addImage(logoDataUrl, 'PNG', marginL, 40, 140, 51);
        } catch (e) {
            console.warn('Logo error:', e);
        }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...TEAL);
    doc.text('ELECTRONIC TICKET RECEIPT', marginR, 52, { align: 'right' });

    doc.setFontSize(9);
    doc.setTextColor(...GOLD);
    doc.text('VIETNAM AIRLINES - SKYTEAM MEMBER', marginR, 65, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUT);
    doc.text('Issuing Carrier: VIETNAM AIRLINES (VN - 738)', marginR, 77, { align: 'right' });

    let curY = 96;

    // Booking Details Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 60, 'FD');

    doc.line(marginL, curY + 20, marginR, curY + 20);
    doc.line(marginL, curY + 40, marginR, curY + 40);

    // Row 1
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...TEAL);
    doc.text('Passenger Name:', marginL + 8, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(paxList[0].name), marginL + 110, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...TEAL);
    doc.text('Booking Ref (PNR):', marginL + 285, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...TEAL);
    doc.text(toSafeAscii(pnr), marginL + 380, curY + 13);

    // Row 2
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...TEAL);
    doc.text('Ticket Number:', marginL + 8, curY + 33);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(ticketNo), marginL + 110, curY + 33);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEAL);
    doc.text('Date of Issue:', marginL + 285, curY + 33);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(issuedDate), marginL + 380, curY + 33);

    // Row 3
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEAL);
    doc.text('Issuing Office:', marginL + 8, curY + 53);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text('VIETNAM AIRLINES OFFICIAL', marginL + 110, curY + 53);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEAL);
    doc.text('Booking Status:', marginL + 285, curY + 53);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...GREEN);
    doc.text('Confirmed / OK', marginL + 380, curY + 53);

    curY += 72;

    // Flight Details Title
    doc.setFillColor(...GOLD);
    doc.rect(marginL, curY, 3, 11, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...TEAL);
    doc.text('FLIGHT DETAILS & ITINERARY', marginL + 8, curY + 9);

    curY += 15;

    // Flight Table Header
    doc.setFillColor(...TEAL);
    doc.rect(marginL, curY, contentW, 18, 'F');
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 18, 'D');

    // Column boundaries (515 pt total):
    // FLIGHT: 40..108 (68pt), DEPARTURE: 108..204 (96pt), ARRIVAL: 204..300 (96pt)
    // CLASS: 300..384 (84pt), SEAT: 384..420 (36pt), BAGGAGE: 420..510 (90pt), STATUS: 510..555 (45pt)
    const colDividers = [108, 204, 300, 384, 420, 510];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('FLIGHT', 40 + 6, curY + 12);
    doc.text('DEPARTURE', 108 + 6, curY + 12);
    doc.text('ARRIVAL', 204 + 6, curY + 12);
    doc.text('CLASS', 300 + 6, curY + 12);
    doc.text('SEAT', 384 + 18, curY + 12, { align: 'center' });
    doc.text('BAGGAGE', 420 + 6, curY + 12);
    doc.text('STATUS', 510 + 22.5, curY + 12, { align: 'center' });

    curY += 18;

    // Flight Rows
    const rowH = 48;
    flights.forEach((fl, idx) => {
        doc.setFillColor(idx % 2 === 0 ? 255 : BG_LIGHT[0], idx % 2 === 0 ? 255 : BG_LIGHT[1], idx % 2 === 0 ? 255 : BG_LIGHT[2]);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.8);
        doc.rect(marginL, curY, contentW, rowH, 'FD');

        // Draw vertical cell dividers so full table grid is preserved
        colDividers.forEach(x => {
            doc.line(x, curY, x, curY + rowH);
        });

        // Flight Column (40..108)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...TEAL);
        doc.text(toSafeAscii(fl.flightNo), 40 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text('Vietnam Airlines', 40 + 6, curY + 25);
        doc.text(toSafeAscii(fl.aircraft || 'Boeing 787-9'), 40 + 6, curY + 36);

        // Departure Column (108..204)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_DK);
        doc.text(`${toSafeAscii(fl.depCity)} (${toSafeAscii(fl.fromCode)})`, 108 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.depDateShort || fl.depDateFormatted || ''), 108 + 6, curY + 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEAL);
        const depTermText = fl.depTerminalDisplay ? `  ${fl.depTerminalDisplay}` : '';
        doc.text(`${toSafeAscii(fl.depTime)}${depTermText}`, 108 + 6, curY + 36);

        // Arrival Column (204..300)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_DK);
        doc.text(`${toSafeAscii(fl.arrCity)} (${toSafeAscii(fl.toCode)})`, 204 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.arrDateShort || fl.arrDateFormatted || fl.depDateShort || ''), 204 + 6, curY + 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEAL);
        const arrTermText = fl.arrTerminalDisplay ? `  ${fl.arrTerminalDisplay}` : '';
        doc.text(`${toSafeAscii(fl.arrTime)}${arrTermText}`, 204 + 6, curY + 36);

        // Class Column (300..384)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(fl.flightClass || 'Economy (K)'), 300 + 6, curY + 16);

        if (fl.fareBasis) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.5);
            doc.setTextColor(...TEXT_MUT);
            doc.text(`Fare: ${toSafeAscii(fl.fareBasis)}`, 300 + 6, curY + 28);
        }

        // Seat Column (384..420)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...TEAL);
        doc.text(toSafeAscii(fl.seat), 384 + 18, curY + 24, { align: 'center' });

        // Baggage Column (420..510)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(checkedBag), 420 + 6, curY + 16);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`Carry-on: ${carryOnText}`, 420 + 6, curY + 28);

        // Status Column (510..555)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...GREEN);
        doc.text('OK', 510 + 22.5, curY + 24, { align: 'center' });

        curY += rowH;
    });

    curY += 12;

    // Payment Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 36, 'FD');
    doc.line(marginL, curY + 18, marginR, curY + 18);
    doc.line(marginL + 285, curY, marginL + 285, curY + 18); // Divider between Payment and Total Amount

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...TEAL);
    doc.text('Payment:', marginL + 8, curY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text('ELECTRONIC TICKET / PAID', marginL + 95, curY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEAL);
    doc.text('Total Amount:', marginL + 300, curY + 12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEAL);
    doc.text('INCLUDED / PAID IN FULL', marginL + 380, curY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEAL);
    doc.text('Conditions:', marginL + 8, curY + 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUT);
    doc.text('NON-ENDORSABLE / REBOOKING APPLIES / LOTUSMILES ACCRUAL ELIGIBLE', marginL + 95, curY + 30);

    curY += 46;

    // Notice Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.rect(marginL, curY, contentW, 52, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...TEAL);
    doc.text('IMPORTANT TRAVEL INFORMATION', marginL + 8, curY + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUT);
    doc.text('- Online check-in is available 24 hours to 1 hour before scheduled flight at www.vietnamairlines.com.', marginL + 8, curY + 24);
    doc.text('- Check-in counters close 50 min before domestic flights and 60 min before international flights.', marginL + 8, curY + 34);
    doc.text(`- Free cabin baggage limit: 1 piece (max ${carryOnText}) + 1 small personal item.`, marginL + 8, curY + 44);

    curY += 66;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(140, 149, 159);
    doc.text(toSafeAscii('Vietnam Airlines JSC - 200 Nguyen Son, Long Bien, Hanoi, Vietnam - www.vietnamairlines.com'), contentW / 2 + marginL, curY, { align: 'center' });

    return doc;
}

/* ========================================================================= */
/* 3. CATHAY PACIFIC (CX / 160) - HTML & PDF                                */
/* ========================================================================= */

export function renderCathayPacificTicketHtml(data) {
    const logoSrc = CATHAY_PACIFIC_LOGO_DATA_URL;
    const pnr = (data.pnr || data.bookingNo || '62M8HE').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `160-${Math.floor(2000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'Cathay Pacific', 'CX 714', 'Airbus A350-1000');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '2PC (23kg)');
    const carryOnText = resolveCarryOnText(data, '7kg');

    return `
    <div class="airasia-ticket-wrapper" id="airAsiaTicketDocument" style="background:#ffffff; color:#222222; font-family:'Helvetica Neue', Helvetica, Arial, sans-serif; padding:32px 38px; border-radius:8px; box-shadow:0 2px 12px rgba(0,0,0,0.06); max-width:800px; margin:0 auto; box-sizing:border-box; line-height:1.4; -webkit-print-color-adjust:exact; print-color-adjust:exact;">
        
        <!-- Top Cathay Jade Line -->
        <div style="height:3px; background:#004C48; margin-bottom:18px;"></div>

        <!-- Header -->
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
            <div>
                <img src="${logoSrc}" alt="Cathay Pacific" style="height:28px; max-width:240px; object-fit:contain; display:block;">
            </div>
            <div style="text-align:right;">
                <div style="font-size:19px; font-weight:700; color:#004C48; font-family:'Times New Roman', serif, Georgia; letter-spacing:0.5px;">eTicket Receipt</div>
                <div style="font-size:10px; color:#666666; letter-spacing:0.5px; margin-top:2px;">Cathay Pacific Airways (CX - 160) • oneworld</div>
                <div style="font-size:12px; font-weight:700; color:#004C48; margin-top:2px;">Booking Ref: ${escapeHtml(pnr)}</div>
            </div>
        </div>

        <!-- Passenger & Booking Summary Strip -->
        <table style="width:100%; border-collapse:collapse; background:#F7F9F8; border:1px solid #CDDAD8; font-size:11px; margin-bottom:20px;">
            <tr>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; width:18%; font-weight:700; color:#004C48;">Passenger Name</td>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; width:32%; font-weight:700; color:#222222; font-size:12px;">${escapeHtml(paxList[0].name)}</td>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; width:18%; font-weight:700; color:#004C48;">Booking Reference</td>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; width:32%; font-weight:800; color:#004C48; font-size:13px; letter-spacing:0.5px;">${escapeHtml(pnr)}</td>
            </tr>
            <tr>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; font-weight:700; color:#004C48;">Ticket Number</td>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; font-weight:700; color:#222222;">${escapeHtml(ticketNo)}</td>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; font-weight:700; color:#004C48;">Date of Issue</td>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; color:#222222;">${escapeHtml(issuedDate)}</td>
            </tr>
            <tr>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; font-weight:700; color:#004C48;">Issuing Office</td>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; color:#222222;">CATHAY PACIFIC E-TICKETING / AGENT</td>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; font-weight:700; color:#004C48;">Reservation Status</td>
                <td style="padding:7px 10px; border:1px solid #CDDAD8; font-weight:700; color:#166534;">Confirmed (OK)</td>
            </tr>
        </table>

        <!-- Section: Flight Itinerary -->
        <div style="font-size:11.5px; font-weight:800; color:#004C48; border-left:3px solid #004C48; padding-left:8px; margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px;">
            Sector / Flight Itinerary
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:20px; border:1px solid #CDDAD8;">
            <thead>
                <tr style="background:#004C48; color:#ffffff; text-align:left;">
                    <th style="padding:8px 10px; border:1px solid #004C48; font-weight:700; width:22%;">SECTOR</th>
                    <th style="padding:8px 10px; border:1px solid #004C48; font-weight:700; width:11%;">FLIGHT</th>
                    <th style="padding:8px 10px; border:1px solid #004C48; font-weight:700; width:13%;">DATE</th>
                    <th style="padding:8px 10px; border:1px solid #004C48; font-weight:700; width:14%;">DEP / ARR</th>
                    <th style="padding:8px 10px; border:1px solid #004C48; font-weight:700; width:13%;">CLASS</th>
                    <th style="padding:8px 10px; border:1px solid #004C48; font-weight:700; text-align:center; width:8%;">SEAT</th>
                    <th style="padding:8px 10px; border:1px solid #004C48; font-weight:700; width:11%;">BAGGAGE</th>
                    <th style="padding:8px 10px; border:1px solid #004C48; font-weight:700; text-align:center; width:8%;">STATUS</th>
                </tr>
            </thead>
            <tbody>
                ${flights.map((fl, idx) => `
                <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#F7F9F8'};">
                    <td style="padding:8px 10px; border:1px solid #CDDAD8; vertical-align:top;">
                        <div style="font-weight:700; color:#004C48; font-size:11.5px;">${escapeHtml(fl.depCity)} (${escapeHtml(fl.fromCode)})</div>
                        <div style="font-weight:700; color:#004C48; font-size:11.5px; margin-top:2px;">&rarr; ${escapeHtml(fl.arrCity)} (${escapeHtml(fl.toCode)})</div>
                        <div style="font-size:9.5px; color:#666666; margin-top:3px;">${escapeHtml(fl.aircraft || 'Airbus A350-1000')}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #CDDAD8; vertical-align:top;">
                        <div style="font-weight:800; color:#004C48; font-size:12px;">${escapeHtml(fl.flightNo)}</div>
                        <div style="font-size:9.5px; color:#666666; margin-top:2px;">Cathay Pacific</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #CDDAD8; vertical-align:top;">
                        <div style="font-weight:700; color:#222222;">${escapeHtml(fl.depDateShort || fl.depDateFormatted)}</div>
                        <div style="font-size:9.5px; color:#666666; margin-top:2px;">${escapeHtml(fl.duration || 'Non-Stop')}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #CDDAD8; vertical-align:top;">
                        <div style="font-weight:700; color:#004C48; font-size:11.5px;">${escapeHtml(fl.depTime)} - ${escapeHtml(fl.arrTime)}</div>
                        ${(fl.depTerminalDisplay || fl.arrTerminalDisplay) ? `<div style="font-size:9.5px; color:#666666; margin-top:2px;">${escapeHtml(fl.depTerminalDisplay || '-')} &rarr; ${escapeHtml(fl.arrTerminalDisplay || '-')}</div>` : ''}
                    </td>
                    <td style="padding:8px 10px; border:1px solid #CDDAD8; vertical-align:top;">
                        <div style="font-weight:700; color:#222222;">${escapeHtml(fl.flightClass || 'Economy (K)')}</div>
                        ${fl.fareBasis ? `<div style="font-size:9.5px; color:#666666; margin-top:2px;">Fare: ${escapeHtml(fl.fareBasis)}</div>` : ''}
                    </td>
                    <td style="padding:8px 10px; border:1px solid #CDDAD8; vertical-align:top; text-align:center;">
                        <span style="font-weight:700; color:#004C48; font-size:11px;">${escapeHtml(fl.seat)}</span>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #CDDAD8; vertical-align:top;">
                        <div style="font-weight:700; color:#222222;">${escapeHtml(checkedBag)}</div>
                        <div style="font-size:9.5px; color:#666666;">Cabin: ${escapeHtml(carryOnText)}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #CDDAD8; vertical-align:top; text-align:center;">
                        <span style="font-weight:800; color:#166534;">OK</span>
                    </td>
                </tr>
                `).join('')}
            </tbody>
        </table>

        <!-- Baggage Policy Box -->
        <table style="width:100%; border-collapse:collapse; background:#F7F9F8; border:1px solid #CDDAD8; font-size:10.5px; margin-bottom:18px;">
            <tr>
                <td style="padding:6px 10px; border:1px solid #CDDAD8; width:22%; font-weight:700; color:#004C48;">Checked Baggage</td>
                <td style="padding:6px 10px; border:1px solid #CDDAD8; width:28%; color:#222222;">${escapeHtml(checkedBag)}</td>
                <td style="padding:6px 10px; border:1px solid #CDDAD8; width:22%; font-weight:700; color:#004C48;">Cabin Baggage</td>
                <td style="padding:6px 10px; border:1px solid #CDDAD8; width:28%; color:#222222;">1 piece up to ${escapeHtml(carryOnText)} + 1 small item</td>
            </tr>
            <tr>
                <td style="padding:6px 10px; border:1px solid #CDDAD8; font-weight:700; color:#004C48;">Form of Payment</td>
                <td style="padding:6px 10px; border:1px solid #CDDAD8; color:#222222;">ELECTRONIC TICKET / PAID</td>
                <td style="padding:6px 10px; border:1px solid #CDDAD8; font-weight:700; color:#004C48;">Endorsements</td>
                <td style="padding:6px 10px; border:1px solid #CDDAD8; color:#666666; font-size:10px;">NON-END / REBOOKING FEE APPLIES</td>
            </tr>
        </table>

        <!-- Travel Reminders Notice -->
        <div style="background:#F7F9F8; border:1px solid #CDDAD8; border-radius:6px; padding:10px 14px; font-size:10px; color:#555555; line-height:1.5;">
            <div style="font-weight:800; color:#004C48; margin-bottom:3px; text-transform:uppercase;">Cathay Pacific Travel Reminders</div>
            <div>- Manage Booking & Online Check-in: Available 48 hours up to 90 minutes prior to departure at cathaypacific.com.</div>
            <div>- Airport Bag Drop: Counters close 75 minutes prior to departure. Boarding gates close 20 minutes before departure.</div>
            <div>- Travel Documents: Passengers are responsible for ensuring their passports and entry visas meet requirements.</div>
        </div>

        <div style="text-align:center; font-size:9.5px; color:#8C959F; margin-top:14px;">
            Cathay Pacific Airways Limited • Cathay City, Hong Kong International Airport • www.cathaypacific.com
        </div>

    </div>
    `;
}

export async function generateCathayPacificPdfDoc(data) {
    await loadDocumentLibraries('pdf');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });

    const logoDataUrl = CATHAY_PACIFIC_LOGO_DATA_URL;
    const marginL = 40;
    const marginR = 555;
    const contentW = marginR - marginL; // 515 pt

    const JADE = [0, 76, 72];       // #004C48 (Muted Cathay Jade)
    const BORDER = [205, 218, 216];
    const BG_LIGHT = [247, 249, 248];
    const TEXT_DK = [34, 34, 34];
    const TEXT_MUT = [90, 90, 90];
    const GREEN = [22, 101, 52];

    const pnr = (data.pnr || data.bookingNo || '62M8HE').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `160-${Math.floor(2000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'Cathay Pacific', 'CX 714', 'Airbus A350-1000');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '2PC (23kg)');
    const carryOnText = resolveCarryOnText(data, '7kg');

    // Top Jade Line
    doc.setFillColor(...JADE);
    doc.rect(marginL, 30, contentW, 3, 'F');

    // Header Logo & Titles
    if (logoDataUrl) {
        try {
            doc.addImage(logoDataUrl, 'PNG', marginL, 46, 170, 24);
        } catch (e) {
            console.warn('Logo error:', e);
        }
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(...JADE);
    doc.text('eTicket Receipt', marginR, 52, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUT);
    doc.text('Cathay Pacific Airways (CX - 160) - oneworld', marginR, 65, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...JADE);
    doc.text(`Booking Ref: ${pnr}`, marginR, 77, { align: 'right' });

    let curY = 94;

    // Passenger & Booking Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 60, 'FD');

    doc.line(marginL, curY + 20, marginR, curY + 20);
    doc.line(marginL, curY + 40, marginR, curY + 40);

    // Row 1
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...JADE);
    doc.text('Passenger Name:', marginL + 8, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(paxList[0].name), marginL + 110, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...JADE);
    doc.text('Booking Reference:', marginL + 285, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...JADE);
    doc.text(toSafeAscii(pnr), marginL + 380, curY + 13);

    // Row 2
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...JADE);
    doc.text('Ticket Number:', marginL + 8, curY + 33);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(ticketNo), marginL + 110, curY + 33);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...JADE);
    doc.text('Date of Issue:', marginL + 285, curY + 33);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(issuedDate), marginL + 380, curY + 33);

    // Row 3
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...JADE);
    doc.text('Issuing Office:', marginL + 8, curY + 53);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text('CATHAY PACIFIC E-TICKETING / AGENT', marginL + 110, curY + 53);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...JADE);
    doc.text('Reservation Status:', marginL + 285, curY + 53);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...GREEN);
    doc.text('Confirmed (OK)', marginL + 380, curY + 53);

    curY += 72;

    // Flight Details Title
    doc.setFillColor(...JADE);
    doc.rect(marginL, curY, 3, 11, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...JADE);
    doc.text('SECTOR / FLIGHT ITINERARY', marginL + 8, curY + 9);

    curY += 15;

    // Flight Table Header
    doc.setFillColor(...JADE);
    doc.rect(marginL, curY, contentW, 18, 'F');
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 18, 'D');

    // Column boundaries (515 pt total):
    // SECTOR: 40..152 (112pt), FLIGHT: 152..210 (58pt), DATE: 210..275 (65pt), DEP/ARR: 275..345 (70pt)
    // CLASS: 345..410 (65pt), SEAT: 410..448 (38pt), BAGGAGE: 448..515 (67pt), STATUS: 515..555 (40pt)
    const colDividers = [152, 210, 275, 345, 410, 448, 515];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('SECTOR', 40 + 6, curY + 12);
    doc.text('FLIGHT', 152 + 5, curY + 12);
    doc.text('DATE', 210 + 5, curY + 12);
    doc.text('DEP / ARR', 275 + 5, curY + 12);
    doc.text('CLASS', 345 + 5, curY + 12);
    doc.text('SEAT', 410 + 19, curY + 12, { align: 'center' });
    doc.text('BAGGAGE', 448 + 5, curY + 12);
    doc.text('STATUS', 515 + 20, curY + 12, { align: 'center' });

    curY += 18;

    // Flight Rows
    const rowH = 48;
    flights.forEach((fl, idx) => {
        doc.setFillColor(idx % 2 === 0 ? 255 : BG_LIGHT[0], idx % 2 === 0 ? 255 : BG_LIGHT[1], idx % 2 === 0 ? 255 : BG_LIGHT[2]);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.8);
        doc.rect(marginL, curY, contentW, rowH, 'FD');

        // Draw vertical cell dividers
        colDividers.forEach(x => {
            doc.line(x, curY, x, curY + rowH);
        });

        // Sector Column (40..152)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...JADE);
        doc.text(`${toSafeAscii(fl.depCity)} (${toSafeAscii(fl.fromCode)})`, 40 + 6, curY + 14);
        doc.text(`-> ${toSafeAscii(fl.arrCity)} (${toSafeAscii(fl.toCode)})`, 40 + 6, curY + 25);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.aircraft || 'Airbus A350-1000'), 40 + 6, curY + 36);

        // Flight Column (152..210)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...JADE);
        doc.text(toSafeAscii(fl.flightNo), 152 + 5, curY + 15);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text('Cathay Pacific', 152 + 5, curY + 26);

        // Date Column (210..275)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(fl.depDateShort || fl.depDateFormatted || ''), 210 + 5, curY + 15);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.duration || 'Non-Stop'), 210 + 5, curY + 26);

        // Dep / Arr Column (275..345)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...JADE);
        doc.text(`${toSafeAscii(fl.depTime)} - ${toSafeAscii(fl.arrTime)}`, 275 + 5, curY + 16);

        const termStr = (fl.depTerminalDisplay || fl.arrTerminalDisplay) ? `${toSafeAscii(fl.depTerminalDisplay || '-')} -> ${toSafeAscii(fl.arrTerminalDisplay || '-')}` : '';
        if (termStr) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(...TEXT_MUT);
            doc.text(termStr, 275 + 5, curY + 28);
        }

        // Class Column (345..410)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(fl.flightClass || 'Economy (K)'), 345 + 5, curY + 15);

        if (fl.fareBasis) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.5);
            doc.setTextColor(...TEXT_MUT);
            doc.text(`Fare: ${toSafeAscii(fl.fareBasis)}`, 345 + 5, curY + 26);
        }

        // Seat Column (410..448)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...JADE);
        doc.text(toSafeAscii(fl.seat), 410 + 19, curY + 24, { align: 'center' });

        // Baggage Column (448..515)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(checkedBag), 448 + 5, curY + 16);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`Cabin: ${carryOnText}`, 448 + 5, curY + 28);

        // Status Column (515..555)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...GREEN);
        doc.text('OK', 515 + 20, curY + 24, { align: 'center' });

        curY += rowH;
    });

    curY += 12;

    // Baggage Policy Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 36, 'FD');
    doc.line(marginL, curY + 18, marginR, curY + 18);
    doc.line(marginL + 285, curY, marginL + 285, curY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...JADE);
    doc.text('Checked Baggage:', marginL + 8, curY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(checkedBag), marginL + 95, curY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...JADE);
    doc.text('Cabin Baggage:', marginL + 285, curY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text(`1 piece up to ${carryOnText} + 1 small item`, marginL + 365, curY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...JADE);
    doc.text('Form of Payment:', marginL + 8, curY + 30);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text('ELECTRONIC TICKET / PAID', marginL + 95, curY + 30);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...JADE);
    doc.text('Endorsements:', marginL + 285, curY + 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUT);
    doc.text('NON-END / REBOOKING FEE APPLIES', marginL + 365, curY + 30);

    curY += 46;

    // Reminders Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.rect(marginL, curY, contentW, 52, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...JADE);
    doc.text('CATHAY PACIFIC TRAVEL REMINDERS', marginL + 8, curY + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUT);
    doc.text('- Online Check-in is available 48 hours up to 90 minutes prior to departure at cathaypacific.com.', marginL + 8, curY + 24);
    doc.text('- Bag drop counters close 75 minutes prior to departure. Boarding gates close 20 minutes before departure.', marginL + 8, curY + 34);
    doc.text('- Passengers must hold a valid passport with at least 6 months validity and required destination visas.', marginL + 8, curY + 44);

    curY += 66;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(140, 149, 159);
    doc.text(toSafeAscii('Cathay Pacific Airways Limited - Cathay City, Hong Kong International Airport - www.cathaypacific.com'), contentW / 2 + marginL, curY, { align: 'center' });

    return doc;
}

/* ========================================================================= */
/* 4. HONG KONG AIRLINES (HX / 851) - HTML & PDF                            */
/* ========================================================================= */

export function renderHongKongAirlinesTicketHtml(data) {
    const logoSrc = HONG_KONG_AIRLINES_LOGO_DATA_URL;
    const pnr = (data.pnr || data.bookingNo || 'HX7291').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `851-${Math.floor(2000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'Hong Kong Airlines', 'HX 264', 'Airbus A330-300');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '20 kg');
    const carryOnText = resolveCarryOnText(data, '7kg');

    return `
    <div class="airasia-ticket-wrapper" id="airAsiaTicketDocument" style="background:#ffffff; color:#2D3748; font-family:'Helvetica Neue', Helvetica, Arial, sans-serif; padding:32px 38px; border-radius:8px; box-shadow:0 2px 12px rgba(0,0,0,0.06); max-width:800px; margin:0 auto; box-sizing:border-box; line-height:1.4; -webkit-print-color-adjust:exact; print-color-adjust:exact;">
        
        <!-- Top Deep Burgundy Accent Line -->
        <div style="height:3px; background:#8A1525; margin-bottom:18px;"></div>

        <!-- Header -->
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
            <div>
                <img src="${logoSrc}" alt="Hong Kong Airlines" style="height:50px; max-width:200px; object-fit:contain; display:block;">
            </div>
            <div style="text-align:right;">
                <div style="font-size:17px; font-weight:800; color:#8A1525; letter-spacing:0.5px; text-transform:uppercase;">Electronic Ticket Receipt</div>
                <div style="font-size:11px; font-weight:700; color:#2D3748; letter-spacing:0.5px; margin-top:2px;">HONG KONG AIRLINES (HX - 851)</div>
                <div style="font-size:10px; color:#646E7D; margin-top:2px;">Booking Reference: ${escapeHtml(pnr)}</div>
            </div>
        </div>

        <!-- Booking Overview Table -->
        <table style="width:100%; border-collapse:collapse; background:#FCF8F8; border:1px solid #E2DADB; font-size:11px; margin-bottom:20px;">
            <tr>
                <td style="padding:7px 10px; border:1px solid #E2DADB; width:18%; font-weight:700; color:#8A1525;">Passenger Name</td>
                <td style="padding:7px 10px; border:1px solid #E2DADB; width:32%; font-weight:700; color:#2D3748; font-size:12px;">${escapeHtml(paxList[0].name)}</td>
                <td style="padding:7px 10px; border:1px solid #E2DADB; width:18%; font-weight:700; color:#8A1525;">Booking Ref (PNR)</td>
                <td style="padding:7px 10px; border:1px solid #E2DADB; width:32%; font-weight:800; color:#8A1525; font-size:13px; letter-spacing:0.5px;">${escapeHtml(pnr)}</td>
            </tr>
            <tr>
                <td style="padding:7px 10px; border:1px solid #E2DADB; font-weight:700; color:#8A1525;">E-Ticket Number</td>
                <td style="padding:7px 10px; border:1px solid #E2DADB; font-weight:700; color:#2D3748;">${escapeHtml(ticketNo)}</td>
                <td style="padding:7px 10px; border:1px solid #E2DADB; font-weight:700; color:#8A1525;">Date of Issue</td>
                <td style="padding:7px 10px; border:1px solid #E2DADB; color:#2D3748;">${escapeHtml(issuedDate)}</td>
            </tr>
            <tr>
                <td style="padding:7px 10px; border:1px solid #E2DADB; font-weight:700; color:#8A1525;">Issuing Carrier</td>
                <td style="padding:7px 10px; border:1px solid #E2DADB; color:#2D3748;">HONG KONG AIRLINES (HX)</td>
                <td style="padding:7px 10px; border:1px solid #E2DADB; font-weight:700; color:#8A1525;">Booking Status</td>
                <td style="padding:7px 10px; border:1px solid #E2DADB; font-weight:700; color:#166534;">Confirmed (OK)</td>
            </tr>
        </table>

        <!-- Section Title -->
        <div style="font-size:11.5px; font-weight:800; color:#8A1525; border-left:3px solid #8A1525; padding-left:8px; margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px;">
            Itinerary / Flight Details
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:20px; border:1px solid #E2DADB;">
            <thead>
                <tr style="background:#8A1525; color:#ffffff; text-align:left;">
                    <th style="padding:8px 10px; border:1px solid #8A1525; font-weight:700; width:13%;">FLIGHT</th>
                    <th style="padding:8px 10px; border:1px solid #8A1525; font-weight:700; width:19%;">DEPARTURE</th>
                    <th style="padding:8px 10px; border:1px solid #8A1525; font-weight:700; width:19%;">ARRIVAL</th>
                    <th style="padding:8px 10px; border:1px solid #8A1525; font-weight:700; width:16%;">CLASS</th>
                    <th style="padding:8px 10px; border:1px solid #8A1525; font-weight:700; text-align:center; width:8%;">SEAT</th>
                    <th style="padding:8px 10px; border:1px solid #8A1525; font-weight:700; width:16%;">BAGGAGE</th>
                    <th style="padding:8px 10px; border:1px solid #8A1525; font-weight:700; text-align:center; width:9%;">STATUS</th>
                </tr>
            </thead>
            <tbody>
                ${flights.map((fl, idx) => `
                <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#FCF8F8'};">
                    <td style="padding:8px 10px; border:1px solid #E2DADB; vertical-align:top;">
                        <div style="font-weight:800; color:#8A1525; font-size:12px;">${escapeHtml(fl.flightNo)}</div>
                        <div style="font-size:9.5px; color:#646E7D; margin-top:2px;">Hong Kong Airlines</div>
                        <div style="font-size:9.5px; color:#646E7D;">${escapeHtml(fl.aircraft || 'Airbus A330-300')}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #E2DADB; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748; font-size:11.5px;">${escapeHtml(fl.depCity)} (${escapeHtml(fl.fromCode)})</div>
                        <div style="font-size:10px; color:#646E7D; margin-top:2px;">${escapeHtml(fl.depDateShort || fl.depDateFormatted)}</div>
                        <div style="font-weight:700; color:#8A1525; font-size:12px;">${escapeHtml(fl.depTime)}${fl.depTerminalDisplay ? ` &nbsp;${escapeHtml(fl.depTerminalDisplay)}` : ''}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #E2DADB; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748; font-size:11.5px;">${escapeHtml(fl.arrCity)} (${escapeHtml(fl.toCode)})</div>
                        <div style="font-size:10px; color:#646E7D; margin-top:2px;">${escapeHtml(fl.arrDateShort || fl.arrDateFormatted || fl.depDateShort)}</div>
                        <div style="font-weight:700; color:#8A1525; font-size:12px;">${escapeHtml(fl.arrTime)}${fl.arrTerminalDisplay ? ` &nbsp;${escapeHtml(fl.arrTerminalDisplay)}` : ''}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #E2DADB; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748;">${escapeHtml(fl.flightClass || 'Economy (E)')}</div>
                        ${fl.fareBasis ? `<div style="font-size:9.5px; color:#646E7D; margin-top:2px;">Fare: ${escapeHtml(fl.fareBasis)}</div>` : ''}
                    </td>
                    <td style="padding:8px 10px; border:1px solid #E2DADB; vertical-align:top; text-align:center;">
                        <span style="font-weight:700; color:#8A1525; font-size:11px;">${escapeHtml(fl.seat)}</span>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #E2DADB; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748;">${escapeHtml(checkedBag)}</div>
                        <div style="font-size:9.5px; color:#646E7D;">Carry-on: ${escapeHtml(carryOnText)}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #E2DADB; vertical-align:top; text-align:center;">
                        <span style="font-weight:800; color:#166534;">OK</span>
                    </td>
                </tr>
                `).join('')}
            </tbody>
        </table>

        <!-- Fare Breakdown Box -->
        <table style="width:100%; border-collapse:collapse; background:#FCF8F8; border:1px solid #E2DADB; font-size:10.5px; margin-bottom:18px;">
            <tr>
                <td style="padding:6px 10px; border:1px solid #E2DADB; width:22%; font-weight:700; color:#8A1525;">Form of Payment</td>
                <td style="padding:6px 10px; border:1px solid #E2DADB; width:28%; color:#2D3748;">ELECTRONIC TICKET / CREDIT CARD</td>
                <td style="padding:6px 10px; border:1px solid #E2DADB; width:22%; font-weight:700; color:#8A1525;">Total Amount</td>
                <td style="padding:6px 10px; border:1px solid #E2DADB; width:28%; font-weight:800; color:#8A1525;">PAID / INVOICED</td>
            </tr>
            <tr>
                <td style="padding:6px 10px; border:1px solid #E2DADB; font-weight:700; color:#8A1525;">Endorsements</td>
                <td colspan="3" style="padding:6px 10px; border:1px solid #E2DADB; color:#646E7D; font-size:10px;">
                    NON-ENDORSABLE / REBOOKING RESTRICTIONS APPLY / HONG KONG AIRLINES
                </td>
            </tr>
        </table>

        <!-- Notice Box -->
        <div style="background:#FCF8F8; border:1px solid #E2DADB; border-radius:6px; padding:10px 14px; font-size:10px; color:#646E7D; line-height:1.5;">
            <div style="font-weight:800; color:#8A1525; margin-bottom:3px; text-transform:uppercase;">Important Notices & Reminders</div>
            <div>- Check-in counters close 60 minutes before departure. Boarding gate closes strictly 20 minutes before departure.</div>
            <div>- Free checked baggage allowance: 20kg (1 piece). Maximum dimensions: 158cm (L+W+H). Carry-on baggage: 7kg.</div>
            <div>- Passengers must ensure passports possess at least 6 months validity from date of travel.</div>
        </div>

        <div style="text-align:center; font-size:9.5px; color:#8C959F; margin-top:14px;">
            Hong Kong Airlines Limited • 11/F, One Citygate, Tung Chung, Lantau, Hong Kong • www.hongkongairlines.com
        </div>

    </div>
    `;
}

export async function generateHongKongAirlinesPdfDoc(data) {
    await loadDocumentLibraries('pdf');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });

    const logoDataUrl = HONG_KONG_AIRLINES_LOGO_DATA_URL;
    const marginL = 40;
    const marginR = 555;
    const contentW = marginR - marginL; // 515 pt

    const BURGUNDY = [138, 21, 37]; // #8A1525 (Muted Deep Burgundy)
    const BORDER = [226, 218, 219];
    const BG_LIGHT = [252, 248, 248];
    const TEXT_DK = [45, 55, 72];
    const TEXT_MUT = [100, 110, 125];
    const GREEN = [22, 101, 52];

    const pnr = (data.pnr || data.bookingNo || 'HX7291').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `851-${Math.floor(2000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'Hong Kong Airlines', 'HX 264', 'Airbus A330-300');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '20 kg');
    const carryOnText = resolveCarryOnText(data, '7kg');

    // Top Burgundy Line
    doc.setFillColor(...BURGUNDY);
    doc.rect(marginL, 30, contentW, 3, 'F');

    // Header Logo & Titles
    if (logoDataUrl) {
        try {
            doc.addImage(logoDataUrl, 'PNG', marginL, 38, 75, 54);
        } catch (e) {
            console.warn('Logo error:', e);
        }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...BURGUNDY);
    doc.text('ELECTRONIC TICKET RECEIPT', marginR, 52, { align: 'right' });

    doc.setFontSize(9);
    doc.setTextColor(...TEXT_DK);
    doc.text('HONG KONG AIRLINES (HX - 851)', marginR, 65, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUT);
    doc.text(`Booking Reference: ${pnr}`, marginR, 77, { align: 'right' });

    let curY = 96;

    // Booking Details Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 60, 'FD');

    doc.line(marginL, curY + 20, marginR, curY + 20);
    doc.line(marginL, curY + 40, marginR, curY + 40);

    // Row 1
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...BURGUNDY);
    doc.text('Passenger Name:', marginL + 8, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(paxList[0].name), marginL + 110, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...BURGUNDY);
    doc.text('Booking Ref (PNR):', marginL + 285, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...BURGUNDY);
    doc.text(toSafeAscii(pnr), marginL + 380, curY + 13);

    // Row 2
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...BURGUNDY);
    doc.text('E-Ticket Number:', marginL + 8, curY + 33);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(ticketNo), marginL + 110, curY + 33);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BURGUNDY);
    doc.text('Date of Issue:', marginL + 285, curY + 33);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(issuedDate), marginL + 380, curY + 33);

    // Row 3
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BURGUNDY);
    doc.text('Issuing Carrier:', marginL + 8, curY + 53);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text('HONG KONG AIRLINES (HX)', marginL + 110, curY + 53);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BURGUNDY);
    doc.text('Booking Status:', marginL + 285, curY + 53);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...GREEN);
    doc.text('Confirmed (OK)', marginL + 380, curY + 53);

    curY += 72;

    // Flight Details Title
    doc.setFillColor(...BURGUNDY);
    doc.rect(marginL, curY, 3, 11, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...BURGUNDY);
    doc.text('ITINERARY / FLIGHT DETAILS', marginL + 8, curY + 9);

    curY += 15;

    // Flight Table Header
    doc.setFillColor(...BURGUNDY);
    doc.rect(marginL, curY, contentW, 18, 'F');
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 18, 'D');

    // Column boundaries (515 pt total):
    // FLIGHT: 40..108 (68pt), DEPARTURE: 108..204 (96pt), ARRIVAL: 204..300 (96pt)
    // CLASS: 300..384 (84pt), SEAT: 384..420 (36pt), BAGGAGE: 420..510 (90pt), STATUS: 510..555 (45pt)
    const colDividers = [108, 204, 300, 384, 420, 510];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('FLIGHT', 40 + 6, curY + 12);
    doc.text('DEPARTURE', 108 + 6, curY + 12);
    doc.text('ARRIVAL', 204 + 6, curY + 12);
    doc.text('CLASS', 300 + 6, curY + 12);
    doc.text('SEAT', 384 + 18, curY + 12, { align: 'center' });
    doc.text('BAGGAGE', 420 + 6, curY + 12);
    doc.text('STATUS', 510 + 22.5, curY + 12, { align: 'center' });

    curY += 18;

    // Flight Rows
    const rowH = 48;
    flights.forEach((fl, idx) => {
        doc.setFillColor(idx % 2 === 0 ? 255 : BG_LIGHT[0], idx % 2 === 0 ? 255 : BG_LIGHT[1], idx % 2 === 0 ? 255 : BG_LIGHT[2]);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.8);
        doc.rect(marginL, curY, contentW, rowH, 'FD');

        // Draw vertical cell dividers so full table grid is preserved
        colDividers.forEach(x => {
            doc.line(x, curY, x, curY + rowH);
        });

        // Flight Column (40..108)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...BURGUNDY);
        doc.text(toSafeAscii(fl.flightNo), 40 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text('Hong Kong Airlines', 40 + 6, curY + 25);
        doc.text(toSafeAscii(fl.aircraft || 'Airbus A330'), 40 + 6, curY + 36);

        // Departure Column (108..204)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_DK);
        doc.text(`${toSafeAscii(fl.depCity)} (${toSafeAscii(fl.fromCode)})`, 108 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.depDateShort || fl.depDateFormatted || ''), 108 + 6, curY + 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...BURGUNDY);
        const depTermText = fl.depTerminalDisplay ? `  ${fl.depTerminalDisplay}` : '';
        doc.text(`${toSafeAscii(fl.depTime)}${depTermText}`, 108 + 6, curY + 36);

        // Arrival Column (204..300)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_DK);
        doc.text(`${toSafeAscii(fl.arrCity)} (${toSafeAscii(fl.toCode)})`, 204 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.arrDateShort || fl.arrDateFormatted || fl.depDateShort || ''), 204 + 6, curY + 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...BURGUNDY);
        const arrTermText = fl.arrTerminalDisplay ? `  ${fl.arrTerminalDisplay}` : '';
        doc.text(`${toSafeAscii(fl.arrTime)}${arrTermText}`, 204 + 6, curY + 36);

        // Class Column (300..384)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(fl.flightClass || 'Economy (E)'), 300 + 6, curY + 16);

        if (fl.fareBasis) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.5);
            doc.setTextColor(...TEXT_MUT);
            doc.text(`Fare: ${toSafeAscii(fl.fareBasis)}`, 300 + 6, curY + 28);
        }

        // Seat Column (384..420)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...BURGUNDY);
        doc.text(toSafeAscii(fl.seat), 384 + 18, curY + 24, { align: 'center' });

        // Baggage Column (420..510)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(checkedBag), 420 + 6, curY + 16);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`Carry-on: ${toSafeAscii(carryOnText)}`, 420 + 6, curY + 28);

        // Status Column (510..555)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...GREEN);
        doc.text('OK', 510 + 22.5, curY + 24, { align: 'center' });

        curY += rowH;
    });

    curY += 12;

    // Payment Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 36, 'FD');
    doc.line(marginL, curY + 18, marginR, curY + 18);
    doc.line(marginL + 285, curY, marginL + 285, curY + 18); // Divider between Payment and Total Amount

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...BURGUNDY);
    doc.text('Form of Payment:', marginL + 8, curY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text('ELECTRONIC TICKET / CREDIT CARD', marginL + 95, curY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BURGUNDY);
    doc.text('Total Amount:', marginL + 300, curY + 12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BURGUNDY);
    doc.text('PAID / INVOICED', marginL + 380, curY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BURGUNDY);
    doc.text('Endorsements:', marginL + 8, curY + 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUT);
    doc.text('NON-ENDORSABLE / REBOOKING RESTRICTIONS APPLY / HONG KONG AIRLINES', marginL + 95, curY + 30);

    curY += 46;

    // Notice Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.rect(marginL, curY, contentW, 52, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...BURGUNDY);
    doc.text('IMPORTANT NOTICES & TRAVEL REMINDERS', marginL + 8, curY + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUT);
    doc.text('- Check-in counters close 60 minutes prior to departure. Boarding gate closes strictly 20 minutes before departure.', marginL + 8, curY + 24);
    doc.text(`- Free checked baggage allowance: 20kg (1 piece). Maximum dimensions: 158cm (L+W+H). Carry-on baggage: ${toSafeAscii(carryOnText)}.`, marginL + 8, curY + 34);
    doc.text('- Passengers must hold a valid passport with at least 6 months validity from date of travel.', marginL + 8, curY + 44);

    curY += 66;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(140, 149, 159);
    doc.text(toSafeAscii('Hong Kong Airlines Limited - Tung Chung, Lantau, Hong Kong - www.hongkongairlines.com'), contentW / 2 + marginL, curY, { align: 'center' });

    return doc;
}

/* ========================================================================= */
/* 5. HK EXPRESS (UO) - HTML & PDF                                          */
/* ========================================================================= */

export function renderHkExpressTicketHtml(data) {
    const logoSrc = HK_EXPRESS_LOGO_DATA_URL;
    const pnr = (data.pnr || data.bookingNo || 'UO8812').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `016${Math.floor(1000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'HK Express', 'UO 614', 'Airbus A321neo');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '20 kg');
    const carryOnText = resolveCarryOnText(data, '7kg');

    return `
    <div class="airasia-ticket-wrapper" id="airAsiaTicketDocument" style="background:#ffffff; color:#2D3748; font-family:'Helvetica Neue', Helvetica, Arial, sans-serif; padding:32px 38px; border-radius:8px; box-shadow:0 2px 12px rgba(0,0,0,0.06); max-width:800px; margin:0 auto; box-sizing:border-box; line-height:1.4; -webkit-print-color-adjust:exact; print-color-adjust:exact;">
        
        <!-- Top Corporate Slate Plum Bar -->
        <div style="height:3px; background:#381E54; margin-bottom:18px;"></div>

        <!-- Header -->
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px;">
            <div>
                <img src="${logoSrc}" alt="HK Express" style="height:38px; max-width:200px; object-fit:contain; display:block;">
            </div>
            <div style="text-align:right;">
                <div style="font-size:17px; font-weight:800; color:#381E54; letter-spacing:0.5px; text-transform:uppercase;">Booking Itinerary & E-Receipt</div>
                <div style="font-size:11px; font-weight:700; color:#2A4365; letter-spacing:0.5px; margin-top:2px;">HK EXPRESS (UO) • A CATHAY COMPANY</div>
                <div style="font-size:10px; color:#646E7D; margin-top:2px;">Booking Reference: ${escapeHtml(pnr)}</div>
            </div>
        </div>

        <!-- Booking Overview Table -->
        <table style="width:100%; border-collapse:collapse; background:#F8F9FB; border:1px solid #DAE1E9; font-size:11px; margin-bottom:20px;">
            <tr>
                <td style="padding:7px 10px; border:1px solid #DAE1E9; width:22%; font-weight:700; color:#381E54;">Booking Reference (PNR)</td>
                <td style="padding:7px 10px; border:1px solid #DAE1E9; width:28%; font-weight:800; color:#381E54; font-size:13px; letter-spacing:0.5px;">${escapeHtml(pnr)}</td>
                <td style="padding:7px 10px; border:1px solid #DAE1E9; width:20%; font-weight:700; color:#381E54;">Status</td>
                <td style="padding:7px 10px; border:1px solid #DAE1E9; width:30%; font-weight:700; color:#166534;">CONFIRMED / PAID</td>
            </tr>
            <tr>
                <td style="padding:7px 10px; border:1px solid #DAE1E9; font-weight:700; color:#381E54;">Booking Date</td>
                <td style="padding:7px 10px; border:1px solid #DAE1E9; color:#2D3748;">${escapeHtml(issuedDate)}</td>
                <td style="padding:7px 10px; border:1px solid #DAE1E9; font-weight:700; color:#381E54;">Ticket / Order</td>
                <td style="padding:7px 10px; border:1px solid #DAE1E9; font-weight:700; color:#2D3748;">${escapeHtml(ticketNo)}</td>
            </tr>
        </table>

        <!-- Guest Details Table (CLEAN - NO BUTTON PILLS) -->
        <div style="font-size:11.5px; font-weight:800; color:#381E54; border-left:3px solid #2A4365; padding-left:8px; margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px;">
            Guest & Baggage Details
        </div>
        <table style="width:100%; border-collapse:collapse; background:#ffffff; border:1px solid #DAE1E9; font-size:11px; margin-bottom:20px;">
            <thead>
                <tr style="background:#F0F2F6; color:#381E54; text-align:left;">
                    <th style="padding:7px 10px; border:1px solid #DAE1E9; font-weight:700; width:40%;">GUEST NAME</th>
                    <th style="padding:7px 10px; border:1px solid #DAE1E9; font-weight:700; width:20%; text-align:center;">SEAT</th>
                    <th style="padding:7px 10px; border:1px solid #DAE1E9; font-weight:700; width:20%;">CHECKED BAGGAGE</th>
                    <th style="padding:7px 10px; border:1px solid #DAE1E9; font-weight:700; width:20%;">CABIN BAGGAGE</th>
                </tr>
            </thead>
            <tbody>
                ${paxList.map(p => `
                <tr>
                    <td style="padding:7px 10px; border:1px solid #DAE1E9; font-weight:700; color:#2D3748;">${escapeHtml(p.name)}</td>
                    <td style="padding:7px 10px; border:1px solid #DAE1E9; text-align:center; font-weight:700; color:#381E54;">${escapeHtml(p.seat)}</td>
                    <td style="padding:7px 10px; border:1px solid #DAE1E9; color:#2D3748; font-weight:600;">${escapeHtml(checkedBag)}</td>
                    <td style="padding:7px 10px; border:1px solid #DAE1E9; color:#646E7D;">${escapeHtml(carryOnText)} carry-on</td>
                </tr>
                `).join('')}
            </tbody>
        </table>

        <!-- Section: Flights -->
        <div style="font-size:11.5px; font-weight:800; color:#381E54; border-left:3px solid #381E54; padding-left:8px; margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px;">
            Flight Details
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:20px; border:1px solid #DAE1E9;">
            <thead>
                <tr style="background:#381E54; color:#ffffff; text-align:left;">
                    <th style="padding:8px 10px; border:1px solid #381E54; font-weight:700;">FLIGHT</th>
                    <th style="padding:8px 10px; border:1px solid #381E54; font-weight:700;">DEPARTURE</th>
                    <th style="padding:8px 10px; border:1px solid #381E54; font-weight:700;">ARRIVAL</th>
                    <th style="padding:8px 10px; border:1px solid #381E54; font-weight:700;">AIRCRAFT</th>
                    <th style="padding:8px 10px; border:1px solid #381E54; font-weight:700;">CLASS</th>
                    <th style="padding:8px 10px; border:1px solid #381E54; font-weight:700; text-align:center;">STATUS</th>
                </tr>
            </thead>
            <tbody>
                ${flights.map((fl, idx) => `
                <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#F8F9FB'};">
                    <td style="padding:8px 10px; border:1px solid #DAE1E9; vertical-align:top;">
                        <div style="font-weight:800; color:#381E54; font-size:12px;">${escapeHtml(fl.flightNo)}</div>
                        <div style="font-size:9.5px; color:#646E7D; margin-top:2px;">HK Express</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE1E9; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748; font-size:11.5px;">${escapeHtml(fl.depCity)} (${escapeHtml(fl.fromCode)})</div>
                        <div style="font-size:10px; color:#646E7D; margin-top:2px;">${escapeHtml(fl.depDateShort || fl.depDateFormatted)}</div>
                        <div style="font-weight:700; color:#381E54; font-size:12px;">${escapeHtml(fl.depTime)}${fl.depTerminalDisplay ? ` &nbsp;${escapeHtml(fl.depTerminalDisplay)}` : ''}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE1E9; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748; font-size:11.5px;">${escapeHtml(fl.arrCity)} (${escapeHtml(fl.toCode)})</div>
                        <div style="font-size:10px; color:#646E7D; margin-top:2px;">${escapeHtml(fl.arrDateShort || fl.arrDateFormatted || fl.depDateShort)}</div>
                        <div style="font-weight:700; color:#381E54; font-size:12px;">${escapeHtml(fl.arrTime)}${fl.arrTerminalDisplay ? ` &nbsp;${escapeHtml(fl.arrTerminalDisplay)}` : ''}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE1E9; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748;">${escapeHtml(fl.aircraft || 'Airbus A321neo')}</div>
                        <div style="font-size:9.5px; color:#646E7D; margin-top:2px;">${escapeHtml(fl.duration || 'Non-Stop')}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE1E9; vertical-align:top;">
                        <div style="font-weight:700; color:#2D3748;">${escapeHtml(fl.flightClass || 'Economy (Fun)')}</div>
                    </td>
                    <td style="padding:8px 10px; border:1px solid #DAE1E9; vertical-align:top; text-align:center;">
                        <span style="font-weight:800; color:#166534;">CONFIRMED</span>
                    </td>
                </tr>
                `).join('')}
            </tbody>
        </table>

        <!-- Payment Breakdown Box -->
        <table style="width:100%; border-collapse:collapse; background:#F8F9FB; border:1px solid #DAE1E9; font-size:10.5px; margin-bottom:18px;">
            <tr>
                <td style="padding:6px 10px; border:1px solid #DAE1E9; width:25%; font-weight:700; color:#381E54;">Payment Status</td>
                <td style="padding:6px 10px; border:1px solid #DAE1E9; width:25%; font-weight:700; color:#166534;">COMPLETED / PAID</td>
                <td style="padding:6px 10px; border:1px solid #DAE1E9; width:25%; font-weight:700; color:#381E54;">Total Amount</td>
                <td style="padding:6px 10px; border:1px solid #DAE1E9; width:25%; font-weight:800; color:#381E54;">PAID IN FULL</td>
            </tr>
        </table>

        <!-- Reminders Box -->
        <div style="background:#F8F9FB; border:1px solid #DAE1E9; border-radius:6px; padding:10px 14px; font-size:10px; color:#646E7D; line-height:1.5;">
            <div style="font-weight:800; color:#381E54; margin-bottom:3px; text-transform:uppercase;">HK Express Travel Reminders</div>
            <div>- Online Check-in opens 48 hours and closes 75 minutes before departure at hkexpress.com or mobile app.</div>
            <div>- Arrive at airport at least 2 to 3 hours prior to departure for check-in, document verification and security checks.</div>
            <div>- Strict cabin baggage limits apply: 1 carry-on bag (up to ${escapeHtml(carryOnText)}, 56x36x23cm) + 1 small personal item.</div>
        </div>

        <div style="text-align:center; font-size:9.5px; color:#8C959F; margin-top:14px;">
            Hong Kong Express Airways Limited • Hong Kong International Airport • www.hkexpress.com
        </div>

    </div>
    `;
}

export async function generateHkExpressPdfDoc(data) {
    await loadDocumentLibraries('pdf');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });

    const logoDataUrl = HK_EXPRESS_LOGO_DATA_URL;
    const marginL = 40;
    const marginR = 555;
    const contentW = marginR - marginL; // 515 pt

    const PLUM = [56, 30, 84];      // #381E54 (Corporate Slate Plum)
    const SLATE = [42, 67, 101];    // #2A4365 (Deep Slate Blue)
    const BORDER = [218, 225, 233];
    const BG_LIGHT = [248, 249, 251];
    const TEXT_DK = [45, 55, 72];
    const TEXT_MUT = [100, 110, 125];
    const GREEN = [22, 101, 52];

    const pnr = (data.pnr || data.bookingNo || 'UO8812').trim().toUpperCase();
    const ticketNo = data.ticketNo || data.eTicketNo || `016${Math.floor(1000000000 + Math.random() * 900000000)}`;
    const issuedDate = data.issuedDate || '21 Oct 2026';
    const paxList = preparePaxList(data);
    const flights = prepareFlightList(data, 'HK Express', 'UO 614', 'Airbus A321neo');
    const checkedBag = formatCompactBaggage(data.checkedBaggage, '20 kg');
    const carryOnText = resolveCarryOnText(data, '7kg');

    // Top Stripe
    doc.setFillColor(...PLUM);
    doc.rect(marginL, 30, contentW, 3, 'F');

    // Header Logo & Titles
    if (logoDataUrl) {
        try {
            doc.addImage(logoDataUrl, 'PNG', marginL, 42, 155, 41);
        } catch (e) {
            console.warn('Logo error:', e);
        }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...PLUM);
    doc.text('BOOKING ITINERARY & E-RECEIPT', marginR, 52, { align: 'right' });

    doc.setFontSize(9);
    doc.setTextColor(...SLATE);
    doc.text('HK EXPRESS (UO) - A CATHAY COMPANY', marginR, 65, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUT);
    doc.text(`Booking Reference: ${pnr}`, marginR, 77, { align: 'right' });

    let curY = 94;

    // Booking Overview Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 40, 'FD');
    doc.line(marginL, curY + 20, marginR, curY + 20);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...PLUM);
    doc.text('Booking Reference (PNR):', marginL + 8, curY + 13);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...PLUM);
    doc.text(toSafeAscii(pnr), marginL + 125, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...PLUM);
    doc.text('Status:', marginL + 300, curY + 13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...GREEN);
    doc.text('CONFIRMED / PAID', marginL + 345, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_MUT);
    doc.text('Booking Date:', marginL + 8, curY + 31);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(issuedDate), marginL + 95, curY + 31);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_MUT);
    doc.text('Ticket / Order:', marginL + 300, curY + 31);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_DK);
    doc.text(toSafeAscii(ticketNo), marginL + 375, curY + 31);

    curY += 50;

    // Guest Details Section (CLEAN TEXT - NO BUTTON PILLS)
    doc.setFillColor(...SLATE);
    doc.rect(marginL, curY, 3, 11, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...PLUM);
    doc.text('GUEST & BAGGAGE DETAILS', marginL + 8, curY + 9);

    curY += 15;

    // Guest Details Header
    doc.setFillColor(240, 242, 246);
    doc.setDrawColor(...BORDER);
    doc.rect(marginL, curY, contentW, 16, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...PLUM);
    doc.text('GUEST NAME', marginL + 8, curY + 11);
    doc.text('SEAT', marginL + 220, curY + 11, { align: 'center' });
    doc.text('CHECKED BAGGAGE', marginL + 310, curY + 11);
    doc.text('CABIN BAGGAGE', marginL + 430, curY + 11);

    curY += 16;

    paxList.forEach((p, idx) => {
        doc.setFillColor(idx % 2 === 0 ? 255 : BG_LIGHT[0], idx % 2 === 0 ? 255 : BG_LIGHT[1], idx % 2 === 0 ? 255 : BG_LIGHT[2]);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.8);
        doc.rect(marginL, curY, contentW, 20, 'FD');

        const paxDividers = [marginL + 180, marginL + 270, marginL + 390];
        paxDividers.forEach(x => {
            doc.line(x, curY, x, curY + 20);
        });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(`${idx + 1}. ${toSafeAscii(p.name)}`, marginL + 8, curY + 13);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...PLUM);
        doc.text(toSafeAscii(p.seat), marginL + 225, curY + 13, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(checkedBag), marginL + 280, curY + 13);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...TEXT_MUT);
        doc.text(`${toSafeAscii(carryOnText)} carry-on`, marginL + 400, curY + 13);

        curY += 20;
    });

    curY += 12;

    // Flight Details Section
    doc.setFillColor(...PLUM);
    doc.rect(marginL, curY, 3, 11, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...PLUM);
    doc.text('FLIGHT DETAILS', marginL + 8, curY + 9);

    curY += 15;

    // Flight Table Header
    doc.setFillColor(...PLUM);
    doc.rect(marginL, curY, contentW, 18, 'F');
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 18, 'D');

    // Column dividers for HK Express (515 pt total):
    // FLIGHT: 40..112 (72pt), DEPARTURE: 112..218 (106pt), ARRIVAL: 218..324 (106pt)
    // AIRCRAFT: 324..410 (86pt), CLASS: 410..485 (75pt), STATUS: 485..555 (70pt)
    const uoDividers = [112, 218, 324, 410, 485];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('FLIGHT', 40 + 6, curY + 12);
    doc.text('DEPARTURE', 112 + 6, curY + 12);
    doc.text('ARRIVAL', 218 + 6, curY + 12);
    doc.text('AIRCRAFT', 324 + 6, curY + 12);
    doc.text('CLASS', 410 + 6, curY + 12);
    doc.text('STATUS', 485 + 35, curY + 12, { align: 'center' });

    curY += 18;

    // Flight Rows
    const rowH = 48;
    flights.forEach((fl, idx) => {
        doc.setFillColor(idx % 2 === 0 ? 255 : BG_LIGHT[0], idx % 2 === 0 ? 255 : BG_LIGHT[1], idx % 2 === 0 ? 255 : BG_LIGHT[2]);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.8);
        doc.rect(marginL, curY, contentW, rowH, 'FD');

        // Draw vertical cell dividers
        uoDividers.forEach(x => {
            doc.line(x, curY, x, curY + rowH);
        });

        // Flight Column (40..112)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...PLUM);
        doc.text(toSafeAscii(fl.flightNo), 40 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text('HK Express', 40 + 6, curY + 25);

        // Departure Column (112..218)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_DK);
        doc.text(`${toSafeAscii(fl.depCity)} (${toSafeAscii(fl.fromCode)})`, 112 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.depDateShort || fl.depDateFormatted || ''), 112 + 6, curY + 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...PLUM);
        const depTermText = fl.depTerminalDisplay ? `  ${fl.depTerminalDisplay}` : '';
        doc.text(`${toSafeAscii(fl.depTime)}${depTermText}`, 112 + 6, curY + 36);

        // Arrival Column (218..324)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_DK);
        doc.text(`${toSafeAscii(fl.arrCity)} (${toSafeAscii(fl.toCode)})`, 218 + 6, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.arrDateShort || fl.arrDateFormatted || fl.depDateShort || ''), 218 + 6, curY + 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...PLUM);
        const arrTermText = fl.arrTerminalDisplay ? `  ${fl.arrTerminalDisplay}` : '';
        doc.text(`${toSafeAscii(fl.arrTime)}${arrTermText}`, 218 + 6, curY + 36);

        // Aircraft Column (324..410)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(fl.aircraft || 'Airbus A321neo'), 324 + 6, curY + 16);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.duration || 'Non-Stop'), 324 + 6, curY + 28);

        // Class Column (410..485)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_DK);
        doc.text(toSafeAscii(fl.flightClass || 'Economy (Fun)'), 410 + 6, curY + 22);

        // Status Column (485..555)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...GREEN);
        doc.text('CONFIRMED', 485 + 35, curY + 22, { align: 'center' });

        curY += rowH;
    });

    curY += 12;

    // Payment Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, 20, 'FD');
    doc.line(marginL + 250, curY, marginL + 250, curY + 20);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...PLUM);
    doc.text('Payment Status:', marginL + 8, curY + 13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...GREEN);
    doc.text('COMPLETED / PAID', marginL + 95, curY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...PLUM);
    doc.text('Total Amount:', marginL + 300, curY + 13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...PLUM);
    doc.text('PAID IN FULL', marginL + 380, curY + 13);

    curY += 28;

    // Reminders Box
    doc.setFillColor(...BG_LIGHT);
    doc.setDrawColor(...BORDER);
    doc.rect(marginL, curY, contentW, 52, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...PLUM);
    doc.text('HK EXPRESS TRAVEL REMINDERS', marginL + 8, curY + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...TEXT_MUT);
    doc.text('- Online Check-in opens 48 hours and closes 75 minutes before departure at hkexpress.com or app.', marginL + 8, curY + 24);
    doc.text('- Please arrive at the airport at least 2 to 3 hours prior to departure for check-in and security checks.', marginL + 8, curY + 34);
    doc.text(`- Strict baggage limits: 1 carry-on bag (up to ${toSafeAscii(carryOnText)}, 56x36x23cm) + 1 small personal item.`, marginL + 8, curY + 44);

    curY += 66;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(140, 149, 159);
    doc.text(toSafeAscii('Hong Kong Express Airways Limited - Hong Kong International Airport - www.hkexpress.com'), contentW / 2 + marginL, curY, { align: 'center' });

    return doc;
}

/* ========================================================================= */
/* 6. AIR CHINA (CA / 999) - DEDICATED FLAG CARRIER HTML & PDF               */
/* ========================================================================= */

export function parseAirChinaBaggageDetails(data = {}) {
    const rawChecked = String(data.checkedBaggage || '').trim();
    const checkedLines = rawChecked.split('\n').map(l => l.trim()).filter(Boolean);
    const noBagRx = /(?:no\s*free\s*baggage|no\s*checked\s*baggage|no\s*baggage\s*allowance|not\s*purchased|not\s*included|(?<!\d)0\s*(?:kg|pcs?|pieces?)\b|\bnil\b|\bnone\b)/i;

    let hasChecked = true;
    let checkedStatus = 'INCLUDED';
    let checkedPrimaryLines = [];
    let checkedSub = 'Dimensions (L + W + H) of each piece cannot exceed 158 cm';

    if (checkedLines.length > 0 && noBagRx.test(checkedLines[0])) {
        hasChecked = false;
        checkedStatus = 'NOT INCLUDED (0 KG)';
        checkedPrimaryLines = ['No free checked baggage allowance (Not purchased)'];
        checkedSub = 'Checked baggage is not included on this fare; additional allowance must be purchased separately';
    } else if (checkedLines.length > 1 && checkedLines.every(l => /[:→\-]/.test(l) && (/\d+\s*kg|\d+\s*(?:pc|pcs|pieces?)|no\s*free/i.test(l)))) {
        hasChecked = true;
        checkedStatus = 'PER SECTOR';
        checkedPrimaryLines = checkedLines;
        checkedSub = 'Dimensions (L + W + H) of each piece cannot exceed 158 cm';
    } else if (checkedLines.length > 0) {
        let first = checkedLines[0]
            .replace(/^Checked\s*(?:baggage)?\s*:\s*/i, '')
            .replace(/\s*\|\s*Carry-on\s*:.*$/i, '')
            .trim();
        if (noBagRx.test(first)) {
            hasChecked = false;
            checkedStatus = 'NOT INCLUDED (0 KG)';
            checkedPrimaryLines = ['No free checked baggage allowance (Not purchased)'];
            checkedSub = 'Checked baggage is not included on this fare; additional allowance must be purchased separately';
        } else {
            checkedPrimaryLines = [first];
            if (checkedLines.length > 1) {
                checkedSub = checkedLines.slice(1).join(' • ');
            }
        }
    } else {
        checkedPrimaryLines = ['1 piece per person, 23 kg'];
    }

    const carryWeightRaw = resolveCarryOnText(data, '7kg');
    const carryWeightDisplay = carryWeightRaw.replace(/(\d+)\s*kg/i, '$1 kg');
    const rawCarryLines = String(data.carryOnBaggage || '').split('\n').map(l => l.trim()).filter(Boolean);
    let carryHeadline = rawCarryLines[0] || '1 piece per person';
    if (!/\d+\s*kg/i.test(carryHeadline)) {
        carryHeadline = `${carryHeadline}, ${carryWeightDisplay}`;
    }
    const carrySub = rawCarryLines[1] || 'Dimensions of each piece cannot exceed 55 x 40 x 20 cm';

    const rawPersonalLines = String(data.personalItem || '').split('\n').map(l => l.trim()).filter(Boolean);
    const personalHeadline = rawPersonalLines[0] || '1 small personal item';
    const personalSub = rawPersonalLines[1] || 'Must be placed under the seat in front of you';

    return {
        hasChecked,
        checkedStatus,
        checkedPrimaryLines,
        checkedSub,
        carryWeightDisplay,
        carryHeadline,
        carrySub,
        personalHeadline,
        personalSub
    };
}

function prepareAirChinaPassengers(data = {}, fallbackPnr = '', fallbackTicket = '') {
    if (Array.isArray(data.passengers) && data.passengers.length > 0) {
        return data.passengers.map(p => ({
            name: normalizePaxName(p.name),
            type: p.type || 'Adult',
            eticket: (p.eticket || p.eTicketNo || '').trim() || fallbackTicket,
            pnr: (p.pnr || '').trim().toUpperCase() || fallbackPnr
        }));
    }
    return [{
        name: normalizePaxName(data.passengerName),
        type: data.passengerType || 'Adult',
        eticket: fallbackTicket,
        pnr: fallbackPnr
    }];
}

function prepareAirChinaFlights(data = {}, fallbackPnr = '') {
    const rawList = (Array.isArray(data.flights) && data.flights.length > 0)
        ? data.flights
        : [{
            flightNo: data.flightNo || 'CA905',
            airlineName: data.airlineName || 'Air China',
            pnr: data.pnr || fallbackPnr,
            depTime: data.depTime || '16:15',
            depDateFormatted: data.depDateFormatted || 'Monday, 18 January 2027',
            depAirport: data.depAirport || 'Beijing Capital International Airport (PEK)',
            depTerminal: data.depTerminal || 'Terminal 3',
            arrTime: data.arrTime || '20:25',
            arrDateFormatted: data.arrDateFormatted || data.depDateFormatted || 'Monday, 18 January 2027',
            arrAirport: data.arrAirport || 'Yangon International Airport (RGN)',
            arrTerminal: data.arrTerminal || 'Terminal 1',
            route: data.route || 'Beijing (PEK) - Yangon (RGN)',
            duration: data.duration || '',
            aircraft: data.aircraft || '',
            flightClass: data.flightClass || 'Economy'
        }];

    return rawList.map(fl => {
        const fromCode = extractAirportCode(fl.depAirport) || extractAirportCode(fl.route) || 'PEK';
        const routeCodes = (String(fl.route || '').match(/\b([A-Z]{3})\b/g) || []);
        const toCode = extractAirportCode(fl.arrAirport) || routeCodes[1] || 'RGN';
        const depAirportClean = String(fl.depAirport || `${extractCityName(fl.depAirport) || fromCode} (${fromCode})`).trim();
        const arrAirportClean = String(fl.arrAirport || `${extractCityName(fl.arrAirport) || toCode} (${toCode})`).trim();
        const depTerm = formatTerminalDisplay(fl.depTerminal || '');
        const arrTerm = formatTerminalDisplay(fl.arrTerminal || '');
        const depTermLong = depTerm ? (depTerm.startsWith('T') && /^T\d/i.test(depTerm) ? `Terminal ${depTerm.slice(1)}` : depTerm) : '';
        const arrTermLong = arrTerm ? (arrTerm.startsWith('T') && /^T\d/i.test(arrTerm) ? `Terminal ${arrTerm.slice(1)}` : arrTerm) : '';
        const rawFn = String(fl.flightNo || 'CA905').trim().toUpperCase().replace(/\s+/g, '');
        const flightNo = /^[A-Z]{2}\d+$/.test(rawFn) ? rawFn : (fl.flightNo || 'CA905');
        const routeLabel = fl.route || `${extractCityName(depAirportClean) || fromCode} (${fromCode}) → ${extractCityName(arrAirportClean) || toCode} (${toCode})`;

        return {
            ...fl,
            flightNo,
            airlineName: fl.airlineName || 'Air China',
            sectorPnr: String(fl.pnr || fallbackPnr || '').trim().toUpperCase(),
            fromCode,
            toCode,
            depAirportClean,
            arrAirportClean,
            depTermLong,
            arrTermLong,
            depDateLabel: fl.depDateFormatted || '',
            arrDateLabel: fl.arrDateFormatted || fl.depDateFormatted || '',
            depDateShort: formatShortDate(fl.depDateFormatted || ''),
            arrDateShort: formatShortDate(fl.arrDateFormatted || fl.depDateFormatted || ''),
            cabinLabel: fl.flightClass || data.flightClass || 'Economy',
            routeLabel
        };
    });
}

export function renderAirChinaTicketHtml(data = {}) {
    const logoSrc = AIR_CHINA_LOGO_DATA_URL;
    const pnr = String(data.pnr || (Array.isArray(data.pnrs) && data.pnrs.join(' / ')) || '').trim().toUpperCase() || 'To be advised';
    const bookingNo = String(data.bookingNo || '').trim();
    const hasDistinctBookingNo = Boolean(bookingNo && bookingNo.toUpperCase() !== pnr);
    const rawTopTicket = String(data.eTicketNo || data.ticketNo || '').trim();
    const topTicketDisplay = rawTopTicket || 'To be advised at check-in';
    const flightClass = String(data.flightClass || (data.flights && data.flights[0]?.flightClass) || 'Economy').trim();
    const checkinDisplay = String(data.checkinNotice || '').trim() || 'At least 3 hours prior to departure';

    const paxList = prepareAirChinaPassengers(data, pnr === 'To be advised' ? '' : pnr, topTicketDisplay);
    const flights = prepareAirChinaFlights(data, pnr === 'To be advised' ? '' : pnr);
    const bag = parseAirChinaBaggageDetails(data);

    return `
    <div class="airasia-ticket-wrapper" id="airAsiaTicketDocument" style="background:#ffffff; color:#1A1D24; font-family:'Inter', 'SF Pro Text', 'Helvetica Neue', Helvetica, Arial, sans-serif; padding:32px 38px; border-radius:10px; box-shadow:0 3px 16px rgba(15,23,42,0.07); max-width:800px; margin:0 auto; box-sizing:border-box; line-height:1.45; -webkit-print-color-adjust:exact; print-color-adjust:exact;">

        <!-- Top Imperial Crimson & Gold Accent Rules -->
        <div style="height:4px; background:#C8102E; border-radius:2px 2px 0 0;"></div>
        <div style="height:1.5px; background:#C59B27; margin-top:2px; margin-bottom:20px;"></div>

        <!-- Header -->
        <div style="display:flex; justify-content:space-between; align-items:center; gap:16px; margin-bottom:20px; padding-bottom:16px; border-bottom:1px solid #E5E9F0;">
            <div>
                <img src="${logoSrc}" alt="Air China" style="height:48px; max-width:220px; object-fit:contain; display:block;">
            </div>
            <div style="text-align:right;">
                <div style="font-size:16.5px; font-weight:800; color:#1A1D24; letter-spacing:0.6px; text-transform:uppercase;">Electronic Ticket Itinerary</div>
                <div style="font-size:10.5px; font-weight:700; color:#C8102E; letter-spacing:0.7px; margin-top:2px; text-transform:uppercase;">Air China Limited • Star Alliance Member (CA - 999)</div>
                ${hasDistinctBookingNo ? `<div style="font-size:11px; color:#5A6475; margin-top:3px;">Booking No. <strong style="color:#1A1D24;">${escapeHtml(bookingNo)}</strong></div>` : (data.issuedDate ? `<div style="font-size:10.5px; color:#5A6475; margin-top:3px;">Issued: ${escapeHtml(data.issuedDate)}</div>` : '')}
            </div>
        </div>

        <!-- Booking Summary Strip -->
        <table style="width:100%; border-collapse:collapse; table-layout:fixed; background:#F8F9FC; border:1px solid #DCE1EB; border-radius:6px; font-size:11.5px; margin-bottom:22px;">
            <tr>
                <td style="padding:9px 12px; border:1px solid #DCE1EB; width:26%;">
                    <div style="font-size:9.5px; font-weight:700; color:#647084; text-transform:uppercase; letter-spacing:0.4px;">Airline Booking Ref (PNR)</div>
                    <div style="font-size:14px; font-weight:800; color:#C8102E; letter-spacing:0.6px; margin-top:2px; word-break:break-word;">${escapeHtml(pnr)}</div>
                </td>
                <td style="padding:9px 12px; border:1px solid #DCE1EB; width:26%;">
                    <div style="font-size:9.5px; font-weight:700; color:#647084; text-transform:uppercase; letter-spacing:0.4px;">${hasDistinctBookingNo ? 'Booking / Order No.' : 'E-Ticket Number'}</div>
                    <div style="font-size:12px; font-weight:700; color:#1A1D24; margin-top:3px; word-break:break-word;">${escapeHtml(hasDistinctBookingNo ? bookingNo : topTicketDisplay)}</div>
                </td>
                <td style="padding:9px 12px; border:1px solid #DCE1EB; width:22%;">
                    <div style="font-size:9.5px; font-weight:700; color:#647084; text-transform:uppercase; letter-spacing:0.4px;">Cabin Class &amp; Status</div>
                    <div style="font-size:12px; font-weight:700; color:#1A1D24; margin-top:3px;">${escapeHtml(flightClass)} · <span style="color:#15803D;">Confirmed</span></div>
                </td>
                <td style="padding:9px 12px; border:1px solid #DCE1EB; width:26%;">
                    <div style="font-size:9.5px; font-weight:700; color:#647084; text-transform:uppercase; letter-spacing:0.4px;">Airport Check-in</div>
                    <div style="font-size:11.5px; font-weight:700; color:#1A1D24; margin-top:3px;">${escapeHtml(checkinDisplay)}</div>
                </td>
            </tr>
        </table>

        <!-- Section: Passenger Information -->
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
            <span style="display:inline-block; width:3.5px; height:14px; background:#C8102E; border-radius:2px;"></span>
            <span style="font-size:12px; font-weight:800; color:#1A1D24; text-transform:uppercase; letter-spacing:0.5px;">Passenger Information</span>
        </div>

        <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:11.5px; margin-bottom:22px; border:1px solid #DCE1EB;">
            <thead>
                <tr style="background:#1A1D24; color:#ffffff; text-align:left;">
                    <th style="padding:8px 12px; border:1px solid #1A1D24; width:40%; font-size:10.5px; letter-spacing:0.4px;">PASSENGER NAME</th>
                    <th style="padding:8px 12px; border:1px solid #1A1D24; width:14%; font-size:10.5px; letter-spacing:0.4px;">TYPE</th>
                    <th style="padding:8px 12px; border:1px solid #1A1D24; width:26%; font-size:10.5px; letter-spacing:0.4px;">E-TICKET NO.</th>
                    <th style="padding:8px 12px; border:1px solid #1A1D24; width:20%; font-size:10.5px; letter-spacing:0.4px;">BOOKING REF</th>
                </tr>
            </thead>
            <tbody>
                ${paxList.map((p, idx) => `
                <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#F8F9FC'};">
                    <td style="padding:9px 12px; border:1px solid #DCE1EB; font-weight:800; color:#1A1D24; word-break:break-word;">${escapeHtml(p.name)}</td>
                    <td style="padding:9px 12px; border:1px solid #DCE1EB; color:#4A5568;">${escapeHtml(p.type)}</td>
                    <td style="padding:9px 12px; border:1px solid #DCE1EB; font-weight:700; color:#1A1D24; word-break:break-word;">${escapeHtml(p.eticket || topTicketDisplay)}</td>
                    <td style="padding:9px 12px; border:1px solid #DCE1EB; font-weight:800; color:#C8102E; letter-spacing:0.4px; word-break:break-word;">${escapeHtml(p.pnr || pnr)}</td>
                </tr>
                `).join('')}
            </tbody>
        </table>

        <!-- Section: Flight Itinerary -->
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
            <span style="display:inline-block; width:3.5px; height:14px; background:#C8102E; border-radius:2px;"></span>
            <span style="font-size:12px; font-weight:800; color:#1A1D24; text-transform:uppercase; letter-spacing:0.5px;">Flight Itinerary</span>
        </div>

        <div style="display:flex; flex-direction:column; gap:12px; margin-bottom:22px;">
            ${flights.map(fl => `
            <div style="border:1px solid #DCE1EB; border-radius:6px; overflow:hidden; background:#ffffff;">
                <!-- Sector Ribbon -->
                <div style="background:#F8F9FC; border-bottom:1px solid #DCE1EB; padding:8px 14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span style="background:#C8102E; color:#ffffff; font-weight:800; font-size:11.5px; padding:2px 9px; border-radius:4px; letter-spacing:0.5px;">${escapeHtml(fl.flightNo)}</span>
                        <span style="font-weight:700; font-size:12px; color:#1A1D24;">${escapeHtml(fl.airlineName)}</span>
                        <span style="color:#94A3B8;">•</span>
                        <span style="font-size:11.5px; font-weight:600; color:#4A5568;">${escapeHtml(fl.cabinLabel)}</span>
                        ${fl.aircraft ? `<span style="color:#94A3B8;">•</span><span style="font-size:11px; color:#647084;">${escapeHtml(fl.aircraft)}</span>` : ''}
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        ${fl.sectorPnr ? `<span style="background:#FFF1F2; color:#C8102E; border:1px solid #FECDD3; font-weight:800; font-size:10.5px; padding:2px 8px; border-radius:4px; letter-spacing:0.4px;">PNR: ${escapeHtml(fl.sectorPnr)}</span>` : ''}
                        <span style="background:#ECFDF5; color:#15803D; border:1px solid #A7F3D0; font-weight:700; font-size:10.5px; padding:2px 8px; border-radius:4px;">CONFIRMED</span>
                    </div>
                </div>

                <!-- Departure / Route / Arrival Grid -->
                <table style="width:100%; border-collapse:collapse; table-layout:fixed;">
                    <tr>
                        <td style="padding:13px 14px; width:41%; vertical-align:top;">
                            <div style="font-size:9.5px; font-weight:700; color:#647084; text-transform:uppercase; letter-spacing:0.5px;">Departure</div>
                            <div style="display:flex; align-items:baseline; gap:8px; margin-top:3px;">
                                <span style="font-size:20px; font-weight:800; color:#1A1D24; letter-spacing:0.3px;">${escapeHtml(fl.depTime || '—')}</span>
                                <span style="font-size:12px; font-weight:800; color:#C8102E;">${escapeHtml(fl.fromCode)}</span>
                            </div>
                            <div style="font-size:11.5px; font-weight:700; color:#2D3748; margin-top:3px;">${escapeHtml(fl.depDateLabel)}</div>
                            <div style="font-size:11.5px; color:#4A5568; margin-top:2px; word-break:break-word;">${escapeHtml(fl.depAirportClean)}</div>
                            ${fl.depTermLong ? `<div style="display:inline-block; margin-top:4px; background:#F1F5F9; color:#334155; font-weight:700; font-size:10.5px; padding:1.5px 7px; border-radius:3px;">${escapeHtml(fl.depTermLong)}</div>` : ''}
                        </td>
                        <td style="padding:13px 8px; width:18%; vertical-align:middle; text-align:center;">
                            <div style="font-size:10px; font-weight:700; color:#647084; margin-bottom:4px;">${escapeHtml(fl.duration || 'Direct')}</div>
                            <div style="position:relative; height:2px; background:#CBD5E1; margin:0 6px;">
                                <span style="position:absolute; right:-2px; top:-4px; width:0; height:0; border-top:5px solid transparent; border-bottom:5px solid transparent; border-left:7px solid #C8102E;"></span>
                            </div>
                            <div style="font-size:9.5px; color:#94A3B8; margin-top:5px; font-weight:600;">${escapeHtml(fl.fromCode)} → ${escapeHtml(fl.toCode)}</div>
                        </td>
                        <td style="padding:13px 14px; width:41%; vertical-align:top;">
                            <div style="font-size:9.5px; font-weight:700; color:#647084; text-transform:uppercase; letter-spacing:0.5px;">Arrival</div>
                            <div style="display:flex; align-items:baseline; gap:8px; margin-top:3px;">
                                <span style="font-size:20px; font-weight:800; color:#1A1D24; letter-spacing:0.3px;">${escapeHtml(fl.arrTime || '—')}</span>
                                <span style="font-size:12px; font-weight:800; color:#C8102E;">${escapeHtml(fl.toCode)}</span>
                            </div>
                            <div style="font-size:11.5px; font-weight:700; color:#2D3748; margin-top:3px;">${escapeHtml(fl.arrDateLabel)}</div>
                            <div style="font-size:11.5px; color:#4A5568; margin-top:2px; word-break:break-word;">${escapeHtml(fl.arrAirportClean)}</div>
                            ${fl.arrTermLong ? `<div style="display:inline-block; margin-top:4px; background:#F1F5F9; color:#334155; font-weight:700; font-size:10.5px; padding:1.5px 7px; border-radius:3px;">${escapeHtml(fl.arrTermLong)}</div>` : ''}
                        </td>
                    </tr>
                </table>
            </div>
            `).join('')}
        </div>

        <!-- Section: Baggage Allowance (Exact Checked & Hand Carry) -->
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
            <span style="display:inline-block; width:3.5px; height:14px; background:#C8102E; border-radius:2px;"></span>
            <span style="font-size:12px; font-weight:800; color:#1A1D24; text-transform:uppercase; letter-spacing:0.5px;">Baggage Allowance</span>
        </div>

        <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:11.5px; margin-bottom:20px; border:1px solid #E5C7CC; background:#FFF9FA;">
            <tr>
                <td style="padding:10px 14px; border:1px solid #E5C7CC; width:28%; vertical-align:top; background:#FFF1F3;">
                    <div style="font-weight:800; color:#1A1D24;">Checked Baggage</div>
                    <span style="display:inline-block; margin-top:4px; font-size:9.5px; font-weight:800; padding:1.5px 6px; border-radius:3px; ${bag.hasChecked ? 'background:#DCFCE7; color:#166534; border:1px solid #86EFAC;' : 'background:#FEF2F2; color:#B91C1C; border:1px solid #FECACA;'}">${escapeHtml(bag.checkedStatus)}</span>
                </td>
                <td style="padding:10px 14px; border:1px solid #E5C7CC; width:72%; vertical-align:top;">
                    ${bag.checkedPrimaryLines.map((line, idx) => `
                        <div style="font-weight:800; font-size:12.5px; color:${bag.hasChecked ? '#1A1D24' : '#B91C1C'}; ${idx > 0 ? 'margin-top:3px;' : ''}">${escapeHtml(line)}</div>
                    `).join('')}
                    <div style="font-size:10.5px; color:#5A6475; margin-top:3px;">${escapeHtml(bag.checkedSub)}</div>
                </td>
            </tr>
            <tr>
                <td style="padding:10px 14px; border:1px solid #E5C7CC; vertical-align:top; background:#FFF1F3;">
                    <div style="font-weight:800; color:#1A1D24;">Carry-on (Hand Carry)</div>
                    <span style="display:inline-block; margin-top:4px; font-size:9.5px; font-weight:800; padding:1.5px 6px; border-radius:3px; background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE;">CABIN • ${escapeHtml(bag.carryWeightDisplay.toUpperCase())}</span>
                </td>
                <td style="padding:10px 14px; border:1px solid #E5C7CC; vertical-align:top;">
                    <div style="font-weight:800; font-size:12px; color:#1A1D24;">${escapeHtml(bag.carryHeadline)}</div>
                    <div style="font-size:10.5px; color:#5A6475; margin-top:3px;">${escapeHtml(bag.carrySub)}</div>
                </td>
            </tr>
            <tr>
                <td style="padding:9px 14px; border:1px solid #E5C7CC; vertical-align:top; background:#FFF1F3;">
                    <div style="font-weight:800; color:#1A1D24;">Personal Item</div>
                </td>
                <td style="padding:9px 14px; border:1px solid #E5C7CC; vertical-align:top;">
                    <div style="font-weight:700; font-size:11.5px; color:#1A1D24;">${escapeHtml(bag.personalHeadline)}</div>
                    <div style="font-size:10.5px; color:#5A6475; margin-top:2px;">${escapeHtml(bag.personalSub)}</div>
                </td>
            </tr>
        </table>

        <!-- Important Information -->
        <div style="background:#F8F9FC; border:1px solid #DCE1EB; border-radius:6px; padding:11px 15px; font-size:10.5px; color:#4A5568; line-height:1.55;">
            <div style="font-weight:800; color:#1A1D24; margin-bottom:4px; text-transform:uppercase; font-size:10.5px; letter-spacing:0.4px;">Important Travel Information</div>
            <div>• Please arrive at the departure airport at least <strong>3 hours prior to departure</strong> to allow sufficient time for check-in, security, and immigration formalities.</div>
            <div>• Passengers must present the valid passport / travel document used at the time of booking during check-in and boarding.</div>
            <div>• Flight coupons must be used in the exact sequence shown on the itinerary; otherwise the airline reserves the right to refuse carriage.</div>
        </div>

        <div style="text-align:center; font-size:9.5px; color:#8C959F; margin-top:14px;">
            Air China Limited (CA • 999) • Star Alliance Member • Beijing Capital International Airport • www.airchina.com
        </div>
    </div>
    `;
}

export async function generateAirChinaPdfDoc(data = {}) {
    await loadDocumentLibraries('pdf');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });

    const logoDataUrl = AIR_CHINA_LOGO_DATA_URL;
    const marginL = 38;
    const marginR = 557;
    const contentW = marginR - marginL; // 519 pt
    const pageH = doc.internal.pageSize.getHeight();

    const CRIMSON = [200, 16, 46];      // #C8102E Air China Imperial Crimson
    const GOLD = [197, 155, 39];        // #C59B27 Subtle Flag Carrier Gold
    const CHARCOAL = [26, 29, 36];      // #1A1D24 Deep Logotype Ink
    const TEXT_BODY = [55, 65, 81];     // #374151
    const TEXT_MUT = [100, 112, 132];   // #647084
    const BORDER = [220, 225, 235];     // #DCE1EB
    const BG_CARD = [248, 249, 252];    // #F8F9FC
    const BG_BAG = [255, 249, 250];     // #FFF9FA
    const BG_BAG_LBL = [255, 241, 243]; // #FFF1F3
    const BORDER_BAG = [229, 199, 204]; // #E5C7CC
    const GREEN = [21, 128, 61];        // #15803D
    const RED_WARN = [185, 28, 28];     // #B91C1C

    const pnr = String(data.pnr || (Array.isArray(data.pnrs) && data.pnrs.join(' / ')) || '').trim().toUpperCase() || 'To be advised';
    const bookingNo = String(data.bookingNo || '').trim();
    const hasDistinctBookingNo = Boolean(bookingNo && bookingNo.toUpperCase() !== pnr);
    const rawTopTicket = String(data.eTicketNo || data.ticketNo || '').trim();
    const topTicketDisplay = rawTopTicket || 'To be advised at check-in';
    const flightClass = String(data.flightClass || (data.flights && data.flights[0]?.flightClass) || 'Economy').trim();
    const checkinDisplay = String(data.checkinNotice || '').trim() || 'At least 3 hrs prior';

    const paxList = prepareAirChinaPassengers(data, pnr === 'To be advised' ? '' : pnr, topTicketDisplay);
    const flights = prepareAirChinaFlights(data, pnr === 'To be advised' ? '' : pnr);
    const bag = parseAirChinaBaggageDetails(data);

    const ensureSpace = (neededPt, currentY) => {
        if (currentY + neededPt > pageH - 42) {
            doc.addPage();
            doc.setFillColor(...CRIMSON);
            doc.rect(marginL, 28, contentW, 3, 'F');
            return 44;
        }
        return currentY;
    };

    // Top Dual Accent Rule
    doc.setFillColor(...CRIMSON);
    doc.rect(marginL, 28, contentW, 3.5, 'F');
    doc.setFillColor(...GOLD);
    doc.rect(marginL, 33, contentW, 1.2, 'F');

    // Header Logo (exact 3.236:1 aspect ratio -> 149 x 46 pt)
    if (logoDataUrl) {
        try {
            doc.addImage(logoDataUrl, 'PNG', marginL, 43, 149, 46);
        } catch (e) {
            console.warn('Air China logo draw error:', e);
        }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...CHARCOAL);
    doc.text('ELECTRONIC TICKET ITINERARY', marginR, 54, { align: 'right' });

    doc.setFontSize(8.2);
    doc.setTextColor(...CRIMSON);
    doc.text('AIR CHINA LIMITED  |  STAR ALLIANCE MEMBER (CA - 999)', marginR, 67, { align: 'right' });

    if (hasDistinctBookingNo) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`Booking No. ${toSafeAscii(bookingNo)}`, marginR, 80, { align: 'right' });
    } else if (data.issuedDate) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`Issued: ${toSafeAscii(data.issuedDate)}`, marginR, 80, { align: 'right' });
    }

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.7);
    doc.line(marginL, 96, marginR, 96);

    let curY = 108;

    // Booking Summary Strip (4 columns)
    const sumH = 38;
    doc.setFillColor(...BG_CARD);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, sumH, 'FD');

    const sCol1 = marginL + 134;
    const sCol2 = sCol1 + 136;
    const sCol3 = sCol2 + 118;
    [sCol1, sCol2, sCol3].forEach(x => doc.line(x, curY, x, curY + sumH));

    // Cell 1: PNR
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...TEXT_MUT);
    doc.text('AIRLINE BOOKING REF (PNR)', marginL + 8, curY + 12);
    doc.setFontSize(10.5);
    doc.setTextColor(...CRIMSON);
    doc.text(toSafeAscii(pnr).slice(0, 24), marginL + 8, curY + 27);

    // Cell 2: Booking No or E-Ticket
    doc.setFontSize(6.8);
    doc.setTextColor(...TEXT_MUT);
    doc.text(hasDistinctBookingNo ? 'BOOKING / ORDER NO.' : 'E-TICKET NUMBER', sCol1 + 8, curY + 12);
    doc.setFontSize(8.8);
    doc.setTextColor(...CHARCOAL);
    doc.text(toSafeAscii(hasDistinctBookingNo ? bookingNo : topTicketDisplay).slice(0, 25), sCol1 + 8, curY + 27);

    // Cell 3: Cabin & Status
    doc.setFontSize(6.8);
    doc.setTextColor(...TEXT_MUT);
    doc.text('CLASS & STATUS', sCol2 + 8, curY + 12);
    doc.setFontSize(8.5);
    doc.setTextColor(...CHARCOAL);
    doc.text(`${toSafeAscii(flightClass).slice(0, 13)} / OK`, sCol2 + 8, curY + 27);

    // Cell 4: Check-in
    doc.setFontSize(6.8);
    doc.setTextColor(...TEXT_MUT);
    doc.text('AIRPORT CHECK-IN', sCol3 + 8, curY + 12);
    doc.setFontSize(8);
    doc.setTextColor(...CHARCOAL);
    const checkinLines = doc.splitTextToSize(toSafeAscii(checkinDisplay), marginR - sCol3 - 14);
    doc.text(checkinLines[0] || 'At least 3 hrs prior', sCol3 + 8, curY + 27);

    curY += sumH + 16;

    // Section Title Helper
    const drawSectionHeader = (title, y) => {
        doc.setFillColor(...CRIMSON);
        doc.rect(marginL, y, 3, 11, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...CHARCOAL);
        doc.text(title, marginL + 8, y + 9);
        return y + 16;
    };

    // Passenger Table
    curY = drawSectionHeader('PASSENGER INFORMATION', curY);

    const pColType = marginL + 208;
    const pColTkt = pColType + 72;
    const pColPnr = pColTkt + 136;

    doc.setFillColor(...CHARCOAL);
    doc.rect(marginL, curY, contentW, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    doc.text('PASSENGER NAME', marginL + 8, curY + 12);
    doc.text('TYPE', pColType + 8, curY + 12);
    doc.text('E-TICKET NO.', pColTkt + 8, curY + 12);
    doc.text('BOOKING REF', pColPnr + 8, curY + 12);
    curY += 18;

    paxList.forEach((p, idx) => {
        curY = ensureSpace(22, curY);
        const rowH = 21;
        doc.setFillColor(idx % 2 === 0 ? 255 : BG_CARD[0], idx % 2 === 0 ? 255 : BG_CARD[1], idx % 2 === 0 ? 255 : BG_CARD[2]);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.7);
        doc.rect(marginL, curY, contentW, rowH, 'FD');
        [pColType, pColTkt, pColPnr].forEach(x => doc.line(x, curY, x, curY + rowH));

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...CHARCOAL);
        doc.text(toSafeAscii(p.name).slice(0, 36), marginL + 8, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_BODY);
        doc.text(toSafeAscii(p.type), pColType + 8, curY + 14);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...CHARCOAL);
        doc.text(toSafeAscii(p.eticket || topTicketDisplay).slice(0, 24), pColTkt + 8, curY + 14);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...CRIMSON);
        doc.text(toSafeAscii(p.pnr || pnr).slice(0, 18), pColPnr + 8, curY + 14);

        curY += rowH;
    });

    curY += 16;

    // Flight Itinerary Section
    curY = ensureSpace(105, curY);
    curY = drawSectionHeader('FLIGHT ITINERARY', curY);

    flights.forEach((fl) => {
        const cardH = 88;
        curY = ensureSpace(cardH + 10, curY);

        // Card outer frame
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.8);
        doc.rect(marginL, curY, contentW, cardH, 'FD');

        // Top Sector Ribbon
        const ribH = 22;
        doc.setFillColor(...BG_CARD);
        doc.rect(marginL, curY, contentW, ribH, 'FD');

        // Flight Number Crimson Pill
        doc.setFillColor(...CRIMSON);
        doc.rect(marginL + 8, curY + 4, 48, 14, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text(toSafeAscii(fl.flightNo), marginL + 32, curY + 13.5, { align: 'center' });

        // Carrier & Cabin
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...CHARCOAL);
        const carrierLine = `${toSafeAscii(fl.airlineName)}   |   ${toSafeAscii(fl.cabinLabel)}${fl.aircraft ? `   |   ${toSafeAscii(fl.aircraft)}` : ''}`;
        doc.text(carrierLine, marginL + 64, curY + 14);

        // Sector PNR & Status on right
        let rightCursor = marginR - 8;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...GREEN);
        doc.text('CONFIRMED', rightCursor, curY + 14, { align: 'right' });
        rightCursor -= 62;

        if (fl.sectorPnr) {
            doc.setTextColor(...CRIMSON);
            doc.text(`PNR: ${toSafeAscii(fl.sectorPnr)}`, rightCursor, curY + 14, { align: 'right' });
        }

        // Body Columns: Departure (marginL..marginL+212), Center Arrow (..marginL+307), Arrival (..marginR)
        const bodyY = curY + ribH;
        const depX = marginL + 10;
        const midCenterX = marginL + contentW / 2;
        const arrX = marginL + 312;

        // Departure
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...TEXT_MUT);
        doc.text('DEPARTURE', depX, bodyY + 13);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(...CHARCOAL);
        doc.text(toSafeAscii(fl.depTime || '--:--'), depX, bodyY + 29);

        doc.setFontSize(9.5);
        doc.setTextColor(...CRIMSON);
        doc.text(toSafeAscii(fl.fromCode), depX + 46, bodyY + 29);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_BODY);
        doc.text(toSafeAscii(fl.depDateLabel), depX, bodyY + 42);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.6);
        doc.setTextColor(...TEXT_MUT);
        const depAirportLines = doc.splitTextToSize(toSafeAscii(fl.depAirportClean), 198);
        doc.text(depAirportLines[0] || '', depX, bodyY + 53);
        if (fl.depTermLong) {
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...CHARCOAL);
            doc.text(toSafeAscii(fl.depTermLong), depX, bodyY + 62);
        } else if (depAirportLines[1]) {
            doc.text(depAirportLines[1], depX, bodyY + 62);
        }

        // Center Route Arrow
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.duration || 'Direct'), midCenterX, bodyY + 24, { align: 'center' });

        doc.setDrawColor(190, 198, 212);
        doc.setLineWidth(1.2);
        doc.line(midCenterX - 32, bodyY + 31, midCenterX + 32, bodyY + 31);
        doc.setDrawColor(...CRIMSON);
        doc.setLineWidth(1.5);
        doc.line(midCenterX + 27, bodyY + 27.5, midCenterX + 33, bodyY + 31);
        doc.line(midCenterX + 27, bodyY + 34.5, midCenterX + 33, bodyY + 31);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`${toSafeAscii(fl.fromCode)} -> ${toSafeAscii(fl.toCode)}`, midCenterX, bodyY + 43, { align: 'center' });

        // Arrival
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...TEXT_MUT);
        doc.text('ARRIVAL', arrX, bodyY + 13);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(...CHARCOAL);
        doc.text(toSafeAscii(fl.arrTime || '--:--'), arrX, bodyY + 29);

        doc.setFontSize(9.5);
        doc.setTextColor(...CRIMSON);
        doc.text(toSafeAscii(fl.toCode), arrX + 46, bodyY + 29);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_BODY);
        doc.text(toSafeAscii(fl.arrDateLabel), arrX, bodyY + 42);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.6);
        doc.setTextColor(...TEXT_MUT);
        const arrAirportLines = doc.splitTextToSize(toSafeAscii(fl.arrAirportClean), 198);
        doc.text(arrAirportLines[0] || '', arrX, bodyY + 53);
        if (fl.arrTermLong) {
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...CHARCOAL);
            doc.text(toSafeAscii(fl.arrTermLong), arrX, bodyY + 62);
        } else if (arrAirportLines[1]) {
            doc.text(arrAirportLines[1], arrX, bodyY + 62);
        }

        curY += cardH + 10;
    });

    curY += 6;

    // Baggage Allowance Table (Checked + Hand Carry + Personal Item)
    const checkedRowH = Math.max(36, 22 + bag.checkedPrimaryLines.length * 12);
    const carryRowH = 34;
    const persRowH = 30;
    const totalBagH = checkedRowH + carryRowH + persRowH;

    curY = ensureSpace(totalBagH + 26, curY);
    curY = drawSectionHeader('BAGGAGE ALLOWANCE', curY);

    const bagSplitX = marginL + 146;

    // Row 1: Checked Baggage
    doc.setFillColor(...BG_BAG);
    doc.setDrawColor(...BORDER_BAG);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, checkedRowH, 'FD');
    doc.setFillColor(...BG_BAG_LBL);
    doc.rect(marginL, curY, 146, checkedRowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...CHARCOAL);
    doc.text('Checked Baggage', marginL + 8, curY + 14);

    doc.setFontSize(7);
    doc.setTextColor(...(bag.hasChecked ? GREEN : RED_WARN));
    doc.text(toSafeAscii(bag.checkedStatus), marginL + 8, curY + 26);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...(bag.hasChecked ? CHARCOAL : RED_WARN));
    bag.checkedPrimaryLines.forEach((line, idx) => {
        doc.text(toSafeAscii(line), bagSplitX + 10, curY + 14 + idx * 11.5);
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...TEXT_MUT);
    const checkedSubLines = doc.splitTextToSize(toSafeAscii(bag.checkedSub), marginR - bagSplitX - 18);
    doc.text(checkedSubLines[0] || '', bagSplitX + 10, curY + 15 + bag.checkedPrimaryLines.length * 11.5);

    curY += checkedRowH;

    // Row 2: Carry-on (Hand Carry)
    doc.setFillColor(...BG_BAG);
    doc.setDrawColor(...BORDER_BAG);
    doc.rect(marginL, curY, contentW, carryRowH, 'FD');
    doc.setFillColor(...BG_BAG_LBL);
    doc.rect(marginL, curY, 146, carryRowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...CHARCOAL);
    doc.text('Carry-on (Hand Carry)', marginL + 8, curY + 14);

    doc.setFontSize(7);
    doc.setTextColor(29, 78, 216);
    doc.text(`CABIN  |  ${toSafeAscii(bag.carryWeightDisplay.toUpperCase())}`, marginL + 8, curY + 25);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...CHARCOAL);
    doc.text(toSafeAscii(bag.carryHeadline), bagSplitX + 10, curY + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...TEXT_MUT);
    doc.text(toSafeAscii(bag.carrySub), bagSplitX + 10, curY + 26);

    curY += carryRowH;

    // Row 3: Personal Item
    doc.setFillColor(...BG_BAG);
    doc.setDrawColor(...BORDER_BAG);
    doc.rect(marginL, curY, contentW, persRowH, 'FD');
    doc.setFillColor(...BG_BAG_LBL);
    doc.rect(marginL, curY, 146, persRowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...CHARCOAL);
    doc.text('Personal Item', marginL + 8, curY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.setTextColor(...CHARCOAL);
    doc.text(toSafeAscii(bag.personalHeadline), bagSplitX + 10, curY + 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...TEXT_MUT);
    doc.text(toSafeAscii(bag.personalSub), bagSplitX + 10, curY + 23);

    curY += persRowH + 14;

    // Important Travel Information Box
    curY = ensureSpace(68, curY);
    doc.setFillColor(...BG_CARD);
    doc.setDrawColor(...BORDER);
    doc.rect(marginL, curY, contentW, 52, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...CHARCOAL);
    doc.text('IMPORTANT TRAVEL INFORMATION', marginL + 10, curY + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...TEXT_MUT);
    doc.text('- Please arrive at the departure airport at least 3 hours prior to departure to complete check-in and security.', marginL + 10, curY + 24);
    doc.text('- Passengers must present the valid passport / ID used at booking during check-in, immigration, and boarding.', marginL + 10, curY + 34);
    doc.text('- Flight coupons must be used in sequence as shown on the itinerary; otherwise carriage may be refused.', marginL + 10, curY + 44);

    curY += 66;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(140, 149, 159);
    doc.text('Air China Limited (CA - 999)  |  Star Alliance Member  |  Beijing Capital International Airport  |  www.airchina.com', marginL + contentW / 2, curY, { align: 'center' });

    return doc;
}

/* ========================================================================= */
/* 7. CHINA SOUTHERN AIRLINES (CZ / 784) - DEDICATED FLAG CARRIER HTML & PDF */
/* ========================================================================= */

export function parseChinaSouthernBaggageDetails(data = {}) {
    const rawChecked = String(data.checkedBaggage || '').trim();
    const checkedLines = rawChecked.split('\n').map(l => l.trim()).filter(Boolean);
    const noBagRx = /(?:no\s*free\s*baggage|no\s*checked\s*baggage|no\s*baggage\s*allowance|not\s*purchased|not\s*included|(?<!\d)0\s*(?:kg|pcs?|pieces?)\b|\bnil\b|\bnone\b)/i;

    let hasChecked = true;
    let checkedStatus = 'INCLUDED';
    let checkedPrimaryLines = [];
    let checkedSub = 'Dimensions (L + W + H) of each piece cannot exceed 158 cm';

    if (checkedLines.length > 0 && noBagRx.test(checkedLines[0])) {
        hasChecked = false;
        checkedStatus = 'NOT INCLUDED (0 KG)';
        checkedPrimaryLines = ['No free checked baggage allowance (Not purchased)'];
        checkedSub = 'Checked baggage is not included on this fare; additional allowance must be purchased separately';
    } else if (checkedLines.length > 1 && checkedLines.every(l => /[:→\-]/.test(l) && (/\d+\s*kg|\d+\s*(?:pc|pcs|pieces?)|no\s*free/i.test(l)))) {
        hasChecked = true;
        checkedStatus = 'PER SECTOR';
        checkedPrimaryLines = checkedLines;
        checkedSub = 'Dimensions (L + W + H) of each piece cannot exceed 158 cm';
    } else if (checkedLines.length > 0) {
        const first = checkedLines[0]
            .replace(/^Checked\s*(?:baggage)?\s*:\s*/i, '')
            .replace(/\s*\|\s*Carry-on\s*:.*$/i, '')
            .trim();
        if (noBagRx.test(first)) {
            hasChecked = false;
            checkedStatus = 'NOT INCLUDED (0 KG)';
            checkedPrimaryLines = ['No free checked baggage allowance (Not purchased)'];
            checkedSub = 'Checked baggage is not included on this fare; additional allowance must be purchased separately';
        } else {
            checkedPrimaryLines = [first];
            if (checkedLines.length > 1) {
                checkedSub = checkedLines.slice(1).join(' • ');
            }
        }
    } else {
        checkedPrimaryLines = ['1 piece per person, 23 kg'];
    }

    const carryWeightRaw = resolveCarryOnText(data, '7kg');
    const carryWeightDisplay = carryWeightRaw.replace(/(\d+)\s*kg/i, '$1 kg');
    const rawCarryLines = String(data.carryOnBaggage || '').split('\n').map(l => l.trim()).filter(Boolean);
    let carryHeadline = rawCarryLines[0] || '1 piece per person';
    if (!/\d+\s*kg/i.test(carryHeadline)) {
        carryHeadline = `${carryHeadline}, ${carryWeightDisplay}`;
    }
    const carrySub = rawCarryLines[1] || 'Dimensions of each piece cannot exceed 55 x 40 x 20 cm';

    const rawPersonalLines = String(data.personalItem || '').split('\n').map(l => l.trim()).filter(Boolean);
    const personalHeadline = rawPersonalLines[0] || '1 small personal item';
    const personalSub = rawPersonalLines[1] || 'Must be placed under the seat in front of you';

    return {
        hasChecked,
        checkedStatus,
        checkedPrimaryLines,
        checkedSub,
        carryWeightDisplay,
        carryHeadline,
        carrySub,
        personalHeadline,
        personalSub
    };
}

function prepareChinaSouthernPassengers(data = {}, fallbackPnr = '', fallbackTicket = '') {
    if (Array.isArray(data.passengers) && data.passengers.length > 0) {
        return data.passengers.map(p => ({
            name: normalizePaxName(p.name),
            type: p.type || 'Adult',
            eticket: (p.eticket || p.eTicketNo || '').trim() || fallbackTicket,
            pnr: (p.pnr || '').trim().toUpperCase() || fallbackPnr
        }));
    }
    return [{
        name: normalizePaxName(data.passengerName),
        type: data.passengerType || 'Adult',
        eticket: fallbackTicket,
        pnr: fallbackPnr
    }];
}

function prepareChinaSouthernFlights(data = {}, fallbackPnr = '') {
    const rawList = (Array.isArray(data.flights) && data.flights.length > 0)
        ? data.flights
        : [{
            flightNo: data.flightNo || 'CZ3056',
            airlineName: data.airlineName || 'China Southern Airlines',
            pnr: data.pnr || fallbackPnr,
            depTime: data.depTime || '11:45',
            depDateFormatted: data.depDateFormatted || 'Monday, 18 January 2027',
            depAirport: data.depAirport || 'Yangon International Airport (RGN)',
            depTerminal: data.depTerminal || 'Terminal 1',
            arrTime: data.arrTime || '16:15',
            arrDateFormatted: data.arrDateFormatted || data.depDateFormatted || 'Monday, 18 January 2027',
            arrAirport: data.arrAirport || 'Guangzhou Baiyun International Airport (CAN)',
            arrTerminal: data.arrTerminal || 'Terminal 2',
            route: data.route || 'Yangon (RGN) - Guangzhou (CAN)',
            duration: data.duration || '',
            aircraft: data.aircraft || '',
            flightClass: data.flightClass || 'Economy'
        }];

    return rawList.map(fl => {
        const fromCode = extractAirportCode(fl.depAirport) || extractAirportCode(fl.route) || 'RGN';
        const routeCodes = (String(fl.route || '').match(/\b([A-Z]{3})\b/g) || []);
        const toCode = extractAirportCode(fl.arrAirport) || routeCodes[1] || 'CAN';
        const depAirportClean = String(fl.depAirport || `${extractCityName(fl.depAirport) || fromCode} (${fromCode})`).trim();
        const arrAirportClean = String(fl.arrAirport || `${extractCityName(fl.arrAirport) || toCode} (${toCode})`).trim();
        const depTerm = formatTerminalDisplay(fl.depTerminal || '');
        const arrTerm = formatTerminalDisplay(fl.arrTerminal || '');
        const depTermLong = depTerm ? (depTerm.startsWith('T') && /^T\d/i.test(depTerm) ? `Terminal ${depTerm.slice(1)}` : depTerm) : '';
        const arrTermLong = arrTerm ? (arrTerm.startsWith('T') && /^T\d/i.test(arrTerm) ? `Terminal ${arrTerm.slice(1)}` : arrTerm) : '';
        const rawFn = String(fl.flightNo || 'CZ3056').trim().toUpperCase().replace(/\s+/g, '');
        const flightNo = /^[A-Z]{2}\d+$/.test(rawFn) ? rawFn : (fl.flightNo || 'CZ3056');
        const routeLabel = fl.route || `${extractCityName(depAirportClean) || fromCode} (${fromCode}) → ${extractCityName(arrAirportClean) || toCode} (${toCode})`;

        return {
            ...fl,
            flightNo,
            airlineName: fl.airlineName || 'China Southern Airlines',
            sectorPnr: String(fl.pnr || fallbackPnr || '').trim().toUpperCase(),
            fromCode,
            toCode,
            depAirportClean,
            arrAirportClean,
            depTermLong,
            arrTermLong,
            depDateLabel: fl.depDateFormatted || '',
            arrDateLabel: fl.arrDateFormatted || fl.depDateFormatted || '',
            depDateShort: formatShortDate(fl.depDateFormatted || ''),
            arrDateShort: formatShortDate(fl.arrDateFormatted || fl.depDateFormatted || ''),
            cabinLabel: fl.flightClass || data.flightClass || 'Economy',
            routeLabel
        };
    });
}

export function renderChinaSouthernTicketHtml(data = {}) {
    const logoSrc = CHINA_SOUTHERN_LOGO_DATA_URL;
    const pnr = String(data.pnr || (Array.isArray(data.pnrs) && data.pnrs.join(' / ')) || '').trim().toUpperCase() || 'To be advised';
    const bookingNo = String(data.bookingNo || '').trim();
    const hasDistinctBookingNo = Boolean(bookingNo && bookingNo.toUpperCase() !== pnr);
    const rawTopTicket = String(data.eTicketNo || data.ticketNo || '').trim();
    const topTicketDisplay = rawTopTicket || 'To be advised at check-in';
    const flightClass = String(data.flightClass || (data.flights && data.flights[0]?.flightClass) || 'Economy').trim();
    const checkinDisplay = String(data.checkinNotice || '').trim() || 'At least 3 hours prior to departure';

    const paxList = prepareChinaSouthernPassengers(data, pnr === 'To be advised' ? '' : pnr, topTicketDisplay);
    const flights = prepareChinaSouthernFlights(data, pnr === 'To be advised' ? '' : pnr);
    const bag = parseChinaSouthernBaggageDetails(data);

    return `
    <div class="airasia-ticket-wrapper" id="airAsiaTicketDocument" style="background:#ffffff; color:#0F1E36; font-family:'Inter', 'SF Pro Text', 'Helvetica Neue', Helvetica, Arial, sans-serif; padding:32px 38px; border-radius:10px; box-shadow:0 3px 16px rgba(0,32,91,0.08); max-width:800px; margin:0 auto; box-sizing:border-box; line-height:1.45; overflow:hidden; -webkit-print-color-adjust:exact; print-color-adjust:exact;">

        <!-- Top China Southern Sky Blue & Kapok Red Accent Rules -->
        <div style="height:4.5px; background:linear-gradient(90deg, #0088CE 0%, #006CB5 72%, #00205B 100%); border-radius:2px 2px 0 0;"></div>
        <div style="height:1.5px; background:#E6002D; margin-top:2px; margin-bottom:20px;"></div>

        <!-- Header -->
        <div style="display:flex; justify-content:space-between; align-items:center; gap:18px; margin-bottom:20px; padding-bottom:16px; border-bottom:1px solid #D8E6F2; flex-wrap:wrap;">
            <div style="flex:0 0 auto; min-width:0;">
                <img src="${logoSrc}" alt="China Southern Airlines" style="height:40px; max-width:215px; width:auto; object-fit:contain; display:block;">
            </div>
            <div style="text-align:right; flex:1 1 240px; min-width:0;">
                <div style="font-size:16px; font-weight:800; color:#00205B; letter-spacing:0.6px; text-transform:uppercase;">Electronic Ticket Itinerary</div>
                <div style="font-size:10.5px; font-weight:700; color:#0088CE; letter-spacing:0.65px; margin-top:2px; text-transform:uppercase;">China Southern Airlines (CZ - 784) • Guangzhou Hub</div>
                ${hasDistinctBookingNo ? `<div style="font-size:11px; color:#52647A; margin-top:3px; overflow-wrap:anywhere;">Booking No. <strong style="color:#00205B;">${escapeHtml(bookingNo)}</strong></div>` : (data.issuedDate ? `<div style="font-size:10.5px; color:#52647A; margin-top:3px;">Issued: ${escapeHtml(data.issuedDate)}</div>` : '')}
            </div>
        </div>

        <!-- Booking Summary Strip -->
        <table style="width:100%; border-collapse:collapse; table-layout:fixed; background:#F4F9FD; border:1px solid #CFE2F1; font-size:11.5px; margin-bottom:22px;">
            <tr>
                <td style="padding:10px 12px; border:1px solid #CFE2F1; width:26%; vertical-align:top; overflow-wrap:anywhere; word-break:break-word;">
                    <div style="font-size:9px; font-weight:700; color:#52647A; text-transform:uppercase; letter-spacing:0.45px;">Airline Booking Ref (PNR)</div>
                    <div style="font-size:14px; font-weight:800; color:#0088CE; letter-spacing:0.6px; margin-top:3px;">${escapeHtml(pnr)}</div>
                </td>
                <td style="padding:10px 12px; border:1px solid #CFE2F1; width:26%; vertical-align:top; overflow-wrap:anywhere; word-break:break-word;">
                    <div style="font-size:9px; font-weight:700; color:#52647A; text-transform:uppercase; letter-spacing:0.45px;">${hasDistinctBookingNo ? 'Booking / Order No.' : 'E-Ticket Number'}</div>
                    <div style="font-size:12px; font-weight:700; color:#00205B; margin-top:3px;">${escapeHtml(hasDistinctBookingNo ? bookingNo : topTicketDisplay)}</div>
                </td>
                <td style="padding:10px 12px; border:1px solid #CFE2F1; width:22%; vertical-align:top; overflow-wrap:anywhere; word-break:break-word;">
                    <div style="font-size:9px; font-weight:700; color:#52647A; text-transform:uppercase; letter-spacing:0.45px;">Cabin Class &amp; Status</div>
                    <div style="font-size:12px; font-weight:700; color:#00205B; margin-top:3px;">${escapeHtml(flightClass)} · <span style="color:#15803D;">Confirmed</span></div>
                </td>
                <td style="padding:10px 12px; border:1px solid #CFE2F1; width:26%; vertical-align:top; overflow-wrap:anywhere; word-break:break-word;">
                    <div style="font-size:9px; font-weight:700; color:#52647A; text-transform:uppercase; letter-spacing:0.45px;">Airport Check-in</div>
                    <div style="font-size:11.5px; font-weight:700; color:#00205B; margin-top:3px;">${escapeHtml(checkinDisplay)}</div>
                </td>
            </tr>
        </table>

        <!-- Section: Passenger Information -->
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
            <span style="display:inline-block; width:3.5px; height:14px; background:#0088CE; border-radius:2px;"></span>
            <span style="font-size:12px; font-weight:800; color:#00205B; text-transform:uppercase; letter-spacing:0.55px;">Passenger Information</span>
        </div>

        <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:11.5px; margin-bottom:22px; border:1px solid #CFE2F1;">
            <thead>
                <tr style="background:#00205B; color:#ffffff; text-align:left;">
                    <th style="padding:8px 12px; border:1px solid #00205B; width:39%; font-size:10px; letter-spacing:0.45px;">PASSENGER NAME</th>
                    <th style="padding:8px 12px; border:1px solid #00205B; width:13%; font-size:10px; letter-spacing:0.45px;">TYPE</th>
                    <th style="padding:8px 12px; border:1px solid #00205B; width:27%; font-size:10px; letter-spacing:0.45px;">E-TICKET NO.</th>
                    <th style="padding:8px 12px; border:1px solid #00205B; width:21%; font-size:10px; letter-spacing:0.45px;">BOOKING REF</th>
                </tr>
            </thead>
            <tbody>
                ${paxList.map((p, idx) => `
                <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#F4F9FD'};">
                    <td style="padding:9px 12px; border:1px solid #CFE2F1; font-weight:800; color:#00205B; overflow-wrap:anywhere; word-break:break-word;">${escapeHtml(p.name)}</td>
                    <td style="padding:9px 12px; border:1px solid #CFE2F1; color:#475569; overflow-wrap:anywhere;">${escapeHtml(p.type)}</td>
                    <td style="padding:9px 12px; border:1px solid #CFE2F1; font-weight:700; color:#0F1E36; overflow-wrap:anywhere; word-break:break-word;">${escapeHtml(p.eticket || topTicketDisplay)}</td>
                    <td style="padding:9px 12px; border:1px solid #CFE2F1; font-weight:800; color:#0088CE; letter-spacing:0.4px; overflow-wrap:anywhere; word-break:break-word;">${escapeHtml(p.pnr || pnr)}</td>
                </tr>
                `).join('')}
            </tbody>
        </table>

        <!-- Section: Flight Itinerary -->
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
            <span style="display:inline-block; width:3.5px; height:14px; background:#0088CE; border-radius:2px;"></span>
            <span style="font-size:12px; font-weight:800; color:#00205B; text-transform:uppercase; letter-spacing:0.55px;">Flight Itinerary</span>
        </div>

        <div style="display:flex; flex-direction:column; gap:12px; margin-bottom:22px;">
            ${flights.map(fl => `
            <div style="border:1px solid #CFE2F1; border-radius:7px; overflow:hidden; background:#ffffff;">
                <!-- Sector Ribbon -->
                <div style="background:#F2F8FC; border-bottom:1px solid #CFE2F1; padding:8px 14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0;">
                        <span style="background:#0088CE; color:#ffffff; font-weight:800; font-size:11.5px; padding:2px 9px; border-radius:4px; letter-spacing:0.5px;">${escapeHtml(fl.flightNo)}</span>
                        <span style="font-weight:700; font-size:12px; color:#00205B;">${escapeHtml(fl.airlineName)}</span>
                        <span style="color:#94A3B8;">•</span>
                        <span style="font-size:11.5px; font-weight:600; color:#475569;">${escapeHtml(fl.cabinLabel)}</span>
                        ${fl.aircraft ? `<span style="color:#94A3B8;">•</span><span style="font-size:11px; color:#52647A;">${escapeHtml(fl.aircraft)}</span>` : ''}
                    </div>
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        ${fl.sectorPnr ? `<span style="background:#FFF1F3; color:#C8102E; border:1px solid #FECDD3; font-weight:800; font-size:10.5px; padding:2px 8px; border-radius:4px; letter-spacing:0.4px;">PNR: ${escapeHtml(fl.sectorPnr)}</span>` : ''}
                        <span style="background:#ECFDF5; color:#15803D; border:1px solid #A7F3D0; font-weight:700; font-size:10.5px; padding:2px 8px; border-radius:4px;">CONFIRMED</span>
                    </div>
                </div>

                <!-- Departure / Route / Arrival Grid -->
                <table style="width:100%; border-collapse:collapse; table-layout:fixed;">
                    <tr>
                        <td style="padding:13px 14px; width:41%; vertical-align:top; overflow-wrap:anywhere; word-break:break-word;">
                            <div style="font-size:9px; font-weight:700; color:#52647A; text-transform:uppercase; letter-spacing:0.5px;">Departure</div>
                            <div style="display:flex; align-items:baseline; gap:8px; margin-top:3px; flex-wrap:wrap;">
                                <span style="font-size:20px; font-weight:800; color:#00205B; letter-spacing:0.3px;">${escapeHtml(fl.depTime || '—')}</span>
                                <span style="font-size:12px; font-weight:800; color:#0088CE;">${escapeHtml(fl.fromCode)}</span>
                            </div>
                            <div style="font-size:11.5px; font-weight:700; color:#1E293B; margin-top:3px;">${escapeHtml(fl.depDateLabel)}</div>
                            <div style="font-size:11.5px; color:#475569; margin-top:2px;">${escapeHtml(fl.depAirportClean)}</div>
                            ${fl.depTermLong ? `<div style="display:inline-block; margin-top:5px; background:#EBF5FB; color:#00205B; border:1px solid #CFE2F1; font-weight:700; font-size:10.5px; padding:1.5px 7px; border-radius:3px;">${escapeHtml(fl.depTermLong)}</div>` : ''}
                        </td>
                        <td style="padding:13px 8px; width:18%; vertical-align:middle; text-align:center;">
                            <div style="font-size:10px; font-weight:700; color:#52647A; margin-bottom:5px;">${escapeHtml(fl.duration || 'Direct')}</div>
                            <div style="position:relative; height:2px; background:#B8D7EC; margin:0 6px;">
                                <span style="position:absolute; left:-2px; top:-3px; width:6px; height:6px; border-radius:50%; background:#0088CE;"></span>
                                <span style="position:absolute; right:-2px; top:-4px; width:0; height:0; border-top:5px solid transparent; border-bottom:5px solid transparent; border-left:7px solid #E6002D;"></span>
                            </div>
                            <div style="font-size:9.5px; color:#64748B; margin-top:6px; font-weight:700;">${escapeHtml(fl.fromCode)} → ${escapeHtml(fl.toCode)}</div>
                        </td>
                        <td style="padding:13px 14px; width:41%; vertical-align:top; overflow-wrap:anywhere; word-break:break-word;">
                            <div style="font-size:9px; font-weight:700; color:#52647A; text-transform:uppercase; letter-spacing:0.5px;">Arrival</div>
                            <div style="display:flex; align-items:baseline; gap:8px; margin-top:3px; flex-wrap:wrap;">
                                <span style="font-size:20px; font-weight:800; color:#00205B; letter-spacing:0.3px;">${escapeHtml(fl.arrTime || '—')}</span>
                                <span style="font-size:12px; font-weight:800; color:#0088CE;">${escapeHtml(fl.toCode)}</span>
                            </div>
                            <div style="font-size:11.5px; font-weight:700; color:#1E293B; margin-top:3px;">${escapeHtml(fl.arrDateLabel)}</div>
                            <div style="font-size:11.5px; color:#475569; margin-top:2px;">${escapeHtml(fl.arrAirportClean)}</div>
                            ${fl.arrTermLong ? `<div style="display:inline-block; margin-top:5px; background:#EBF5FB; color:#00205B; border:1px solid #CFE2F1; font-weight:700; font-size:10.5px; padding:1.5px 7px; border-radius:3px;">${escapeHtml(fl.arrTermLong)}</div>` : ''}
                        </td>
                    </tr>
                </table>
            </div>
            `).join('')}
        </div>

        <!-- Section: Baggage Allowance (Exact Checked & 7kg Hand Carry) -->
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
            <span style="display:inline-block; width:3.5px; height:14px; background:#0088CE; border-radius:2px;"></span>
            <span style="font-size:12px; font-weight:800; color:#00205B; text-transform:uppercase; letter-spacing:0.55px;">Baggage Allowance</span>
        </div>

        <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:11.5px; margin-bottom:20px; border:1px solid #C5DFEF; background:#F8FBFE;">
            <tr>
                <td style="padding:10px 14px; border:1px solid #C5DFEF; width:29%; vertical-align:top; background:#EDF6FC; overflow-wrap:anywhere;">
                    <div style="font-weight:800; color:#00205B;">Checked Baggage</div>
                    <span style="display:inline-block; margin-top:4px; font-size:9.5px; font-weight:800; padding:1.5px 6px; border-radius:3px; ${bag.hasChecked ? 'background:#DCFCE7; color:#166534; border:1px solid #86EFAC;' : 'background:#FEF2F2; color:#B91C1C; border:1px solid #FECACA;'}">${escapeHtml(bag.checkedStatus)}</span>
                </td>
                <td style="padding:10px 14px; border:1px solid #C5DFEF; width:71%; vertical-align:top; overflow-wrap:anywhere; word-break:break-word;">
                    ${bag.checkedPrimaryLines.map((line, idx) => `
                        <div style="font-weight:800; font-size:12.5px; color:${bag.hasChecked ? '#00205B' : '#B91C1C'}; ${idx > 0 ? 'margin-top:3px;' : ''}">${escapeHtml(line)}</div>
                    `).join('')}
                    <div style="font-size:10.5px; color:#52647A; margin-top:3px;">${escapeHtml(bag.checkedSub)}</div>
                </td>
            </tr>
            <tr>
                <td style="padding:10px 14px; border:1px solid #C5DFEF; vertical-align:top; background:#EDF6FC; overflow-wrap:anywhere;">
                    <div style="font-weight:800; color:#00205B;">Carry-on (Hand Carry)</div>
                    <span style="display:inline-block; margin-top:4px; font-size:9.5px; font-weight:800; padding:1.5px 6px; border-radius:3px; background:#E0F2FE; color:#0369A1; border:1px solid #BAE6FD;">CABIN • ${escapeHtml(bag.carryWeightDisplay.toUpperCase())}</span>
                </td>
                <td style="padding:10px 14px; border:1px solid #C5DFEF; vertical-align:top; overflow-wrap:anywhere; word-break:break-word;">
                    <div style="font-weight:800; font-size:12px; color:#00205B;">${escapeHtml(bag.carryHeadline)}</div>
                    <div style="font-size:10.5px; color:#52647A; margin-top:3px;">${escapeHtml(bag.carrySub)}</div>
                </td>
            </tr>
            <tr>
                <td style="padding:9px 14px; border:1px solid #C5DFEF; vertical-align:top; background:#EDF6FC; overflow-wrap:anywhere;">
                    <div style="font-weight:800; color:#00205B;">Personal Item</div>
                </td>
                <td style="padding:9px 14px; border:1px solid #C5DFEF; vertical-align:top; overflow-wrap:anywhere; word-break:break-word;">
                    <div style="font-weight:700; font-size:11.5px; color:#00205B;">${escapeHtml(bag.personalHeadline)}</div>
                    <div style="font-size:10.5px; color:#52647A; margin-top:2px;">${escapeHtml(bag.personalSub)}</div>
                </td>
            </tr>
        </table>

        <!-- Important Information -->
        <div style="background:#F4F9FD; border:1px solid #CFE2F1; border-radius:6px; padding:11px 15px; font-size:10.5px; color:#475569; line-height:1.55;">
            <div style="font-weight:800; color:#00205B; margin-bottom:4px; text-transform:uppercase; font-size:10.5px; letter-spacing:0.4px;">Important Travel Information</div>
            <div>• Please arrive at the departure airport at least <strong>3 hours prior to departure</strong> to allow sufficient time for check-in, baggage drop, security, and immigration formalities.</div>
            <div>• Passengers must present the valid passport / travel document used at the time of booking during check-in and boarding.</div>
            <div>• Flight coupons must be used in the exact sequence shown on the itinerary; otherwise the airline reserves the right to refuse carriage.</div>
        </div>

        <div style="text-align:center; font-size:9.5px; color:#7B8DA4; margin-top:14px;">
            China Southern Airlines Co., Ltd. (CZ • 784) • Guangzhou Baiyun International Airport • www.csair.com
        </div>
    </div>
    `;
}

export async function generateChinaSouthernPdfDoc(data = {}) {
    await loadDocumentLibraries('pdf');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });

    const logoDataUrl = CHINA_SOUTHERN_LOGO_DATA_URL;
    const marginL = 38;
    const marginR = 557;
    const contentW = marginR - marginL; // 519 pt
    const pageH = doc.internal.pageSize.getHeight();

    const SKY_BLUE = [0, 136, 206];     // #0088CE China Southern Sky Blue
    const NAVY = [0, 32, 91];           // #00205B China Southern Deep Navy
    const KAPOK_RED = [230, 0, 45];     // #E6002D China Southern Kapok Red
    const TEXT_BODY = [30, 41, 59];     // #1E293B
    const TEXT_MUT = [82, 100, 122];    // #52647A
    const BORDER = [207, 226, 241];     // #CFE2F1
    const BG_CARD = [244, 249, 253];    // #F4F9FD
    const BG_BAG = [248, 251, 254];     // #F8FBFE
    const BG_BAG_LBL = [237, 246, 252]; // #EDF6FC
    const BORDER_BAG = [197, 223, 239]; // #C5DFEF
    const GREEN = [21, 128, 61];        // #15803D
    const RED_WARN = [185, 28, 28];     // #B91C1C
    const CABIN_BLUE = [3, 105, 161];   // #0369A1

    const pnr = String(data.pnr || (Array.isArray(data.pnrs) && data.pnrs.join(' / ')) || '').trim().toUpperCase() || 'To be advised';
    const bookingNo = String(data.bookingNo || '').trim();
    const hasDistinctBookingNo = Boolean(bookingNo && bookingNo.toUpperCase() !== pnr);
    const rawTopTicket = String(data.eTicketNo || data.ticketNo || '').trim();
    const topTicketDisplay = rawTopTicket || 'To be advised at check-in';
    const flightClass = String(data.flightClass || (data.flights && data.flights[0]?.flightClass) || 'Economy').trim();
    const checkinDisplay = String(data.checkinNotice || '').trim() || 'At least 3 hrs prior';

    const paxList = prepareChinaSouthernPassengers(data, pnr === 'To be advised' ? '' : pnr, topTicketDisplay);
    const flights = prepareChinaSouthernFlights(data, pnr === 'To be advised' ? '' : pnr);
    const bag = parseChinaSouthernBaggageDetails(data);

    const ensureSpace = (neededPt, currentY) => {
        if (currentY + neededPt > pageH - 42) {
            doc.addPage();
            doc.setFillColor(...SKY_BLUE);
            doc.rect(marginL, 28, contentW, 3.5, 'F');
            doc.setFillColor(...KAPOK_RED);
            doc.rect(marginL, 33, contentW, 1.2, 'F');
            return 46;
        }
        return currentY;
    };

    // Top Dual Accent Rule (Sky Blue + Kapok Red)
    doc.setFillColor(...SKY_BLUE);
    doc.rect(marginL, 28, contentW, 4, 'F');
    doc.setFillColor(...KAPOK_RED);
    doc.rect(marginL, 33.5, contentW, 1.3, 'F');

    // Header Transparent Logo (exact 4.5283:1 aspect ratio -> 181 x 40 pt)
    if (logoDataUrl) {
        try {
            doc.addImage(logoDataUrl, 'PNG', marginL, 45, 181, 40);
        } catch (e) {
            console.warn('China Southern logo draw error:', e);
        }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...NAVY);
    doc.text('ELECTRONIC TICKET ITINERARY', marginR, 54, { align: 'right' });

    doc.setFontSize(8.2);
    doc.setTextColor(...SKY_BLUE);
    doc.text('CHINA SOUTHERN AIRLINES (CZ - 784)  |  GUANGZHOU HUB', marginR, 67, { align: 'right' });

    if (hasDistinctBookingNo) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`Booking No. ${toSafeAscii(bookingNo)}`, marginR, 80, { align: 'right' });
    } else if (data.issuedDate) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`Issued: ${toSafeAscii(data.issuedDate)}`, marginR, 80, { align: 'right' });
    }

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.75);
    doc.line(marginL, 95, marginR, 95);

    let curY = 107;

    // Booking Summary Strip (4 columns with safe wrapping so nothing overflows)
    const sCol1 = marginL + 134;
    const sCol2 = sCol1 + 136;
    const sCol3 = sCol2 + 118;

    const pnrLines = doc.splitTextToSize(toSafeAscii(pnr), 120);
    const refLines = doc.splitTextToSize(toSafeAscii(hasDistinctBookingNo ? bookingNo : topTicketDisplay), 122);
    const clsLines = doc.splitTextToSize(`${toSafeAscii(flightClass)} / OK`, 104);
    const chkLines = doc.splitTextToSize(toSafeAscii(checkinDisplay), marginR - sCol3 - 14);
    const maxSumLines = Math.max(1, Math.min(2, pnrLines.length), Math.min(2, refLines.length), Math.min(2, clsLines.length), Math.min(2, chkLines.length));
    const sumH = maxSumLines > 1 ? 46 : 38;

    doc.setFillColor(...BG_CARD);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, sumH, 'FD');
    [sCol1, sCol2, sCol3].forEach(x => doc.line(x, curY, x, curY + sumH));

    // Cell 1: PNR
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...TEXT_MUT);
    doc.text('AIRLINE BOOKING REF (PNR)', marginL + 8, curY + 12);
    doc.setFontSize(10);
    doc.setTextColor(...SKY_BLUE);
    doc.text(pnrLines.slice(0, 2), marginL + 8, curY + 26);

    // Cell 2: Booking No or E-Ticket
    doc.setFontSize(6.6);
    doc.setTextColor(...TEXT_MUT);
    doc.text(hasDistinctBookingNo ? 'BOOKING / ORDER NO.' : 'E-TICKET NUMBER', sCol1 + 8, curY + 12);
    doc.setFontSize(8.5);
    doc.setTextColor(...NAVY);
    doc.text(refLines.slice(0, 2), sCol1 + 8, curY + 26);

    // Cell 3: Cabin & Status
    doc.setFontSize(6.6);
    doc.setTextColor(...TEXT_MUT);
    doc.text('CLASS & STATUS', sCol2 + 8, curY + 12);
    doc.setFontSize(8.4);
    doc.setTextColor(...NAVY);
    doc.text(clsLines.slice(0, 2), sCol2 + 8, curY + 26);

    // Cell 4: Check-in
    doc.setFontSize(6.6);
    doc.setTextColor(...TEXT_MUT);
    doc.text('AIRPORT CHECK-IN', sCol3 + 8, curY + 12);
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text(chkLines.slice(0, 2), sCol3 + 8, curY + 26);

    curY += sumH + 16;

    // Section Title Helper
    const drawSectionHeader = (title, y) => {
        doc.setFillColor(...SKY_BLUE);
        doc.rect(marginL, y, 3.2, 11, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...NAVY);
        doc.text(title, marginL + 8, y + 9);
        return y + 16;
    };

    // Passenger Table
    curY = drawSectionHeader('PASSENGER INFORMATION', curY);

    const pColType = marginL + 206;
    const pColTkt = pColType + 68;
    const pColPnr = pColTkt + 138;

    doc.setFillColor(...NAVY);
    doc.rect(marginL, curY, contentW, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    doc.text('PASSENGER NAME', marginL + 8, curY + 12);
    doc.text('TYPE', pColType + 8, curY + 12);
    doc.text('E-TICKET NO.', pColTkt + 8, curY + 12);
    doc.text('BOOKING REF', pColPnr + 8, curY + 12);
    curY += 18;

    paxList.forEach((p, idx) => {
        const nameLines = doc.splitTextToSize(toSafeAscii(p.name), 190);
        const tktLines = doc.splitTextToSize(toSafeAscii(p.eticket || topTicketDisplay), 124);
        const pPnrLines = doc.splitTextToSize(toSafeAscii(p.pnr || pnr), marginR - pColPnr - 12);
        const lineCount = Math.max(1, nameLines.length, tktLines.length, pPnrLines.length);
        const rowH = Math.max(22, 11 + lineCount * 10.5);

        curY = ensureSpace(rowH + 4, curY);
        doc.setFillColor(idx % 2 === 0 ? 255 : BG_CARD[0], idx % 2 === 0 ? 255 : BG_CARD[1], idx % 2 === 0 ? 255 : BG_CARD[2]);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.7);
        doc.rect(marginL, curY, contentW, rowH, 'FD');
        [pColType, pColTkt, pColPnr].forEach(x => doc.line(x, curY, x, curY + rowH));

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(...NAVY);
        doc.text(nameLines, marginL + 8, curY + 14);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_BODY);
        doc.text(toSafeAscii(p.type), pColType + 8, curY + 14);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_BODY);
        doc.text(tktLines, pColTkt + 8, curY + 14);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(...SKY_BLUE);
        doc.text(pPnrLines, pColPnr + 8, curY + 14);

        curY += rowH;
    });

    curY += 16;

    // Flight Itinerary Section
    curY = ensureSpace(105, curY);
    curY = drawSectionHeader('FLIGHT ITINERARY', curY);

    flights.forEach((fl) => {
        const depAirportLines = doc.splitTextToSize(toSafeAscii(fl.depAirportClean), 196);
        const arrAirportLines = doc.splitTextToSize(toSafeAscii(fl.arrAirportClean), 196);
        const extraLines = Math.max(depAirportLines.length, arrAirportLines.length) > 1 ? 9 : 0;
        const cardH = 90 + extraLines;
        curY = ensureSpace(cardH + 10, curY);

        // Card outer frame
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.8);
        doc.rect(marginL, curY, contentW, cardH, 'FD');

        // Top Sector Ribbon
        const ribH = 22;
        doc.setFillColor(...BG_CARD);
        doc.rect(marginL, curY, contentW, ribH, 'FD');

        // Flight Number Sky Blue Pill
        doc.setFillColor(...SKY_BLUE);
        doc.rect(marginL + 8, curY + 4, 52, 14, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.3);
        doc.setTextColor(255, 255, 255);
        doc.text(toSafeAscii(fl.flightNo).slice(0, 9), marginL + 34, curY + 13.5, { align: 'center' });

        // Carrier & Cabin
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.3);
        doc.setTextColor(...NAVY);
        const carrierLine = `${toSafeAscii(fl.airlineName)}  |  ${toSafeAscii(fl.cabinLabel)}${fl.aircraft ? `  |  ${toSafeAscii(fl.aircraft)}` : ''}`;
        const carrierTrunc = doc.splitTextToSize(carrierLine, 270)[0] || '';
        doc.text(carrierTrunc, marginL + 68, curY + 14);

        // Sector PNR & Status on right
        let rightCursor = marginR - 8;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(...GREEN);
        doc.text('CONFIRMED', rightCursor, curY + 14, { align: 'right' });
        rightCursor -= 60;

        if (fl.sectorPnr) {
            doc.setTextColor(...KAPOK_RED);
            doc.text(`PNR: ${toSafeAscii(fl.sectorPnr).slice(0, 12)}`, rightCursor, curY + 14, { align: 'right' });
        }

        // Body Columns
        const bodyY = curY + ribH;
        const depX = marginL + 10;
        const midCenterX = marginL + contentW / 2;
        const arrX = marginL + 312;

        // Departure
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...TEXT_MUT);
        doc.text('DEPARTURE', depX, bodyY + 13);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(...NAVY);
        doc.text(toSafeAscii(fl.depTime || '--:--'), depX, bodyY + 29);

        doc.setFontSize(9.5);
        doc.setTextColor(...SKY_BLUE);
        doc.text(toSafeAscii(fl.fromCode), depX + 46, bodyY + 29);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_BODY);
        doc.text(toSafeAscii(fl.depDateLabel), depX, bodyY + 42);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_MUT);
        doc.text(depAirportLines.slice(0, 2), depX, bodyY + 53);
        if (fl.depTermLong) {
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...NAVY);
            doc.text(toSafeAscii(fl.depTermLong), depX, bodyY + 53 + Math.min(2, depAirportLines.length) * 9.5);
        }

        // Center Route Arrow
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...TEXT_MUT);
        doc.text(toSafeAscii(fl.duration || 'Direct'), midCenterX, bodyY + 24, { align: 'center' });

        doc.setDrawColor(184, 215, 236);
        doc.setLineWidth(1.3);
        doc.line(midCenterX - 32, bodyY + 31, midCenterX + 32, bodyY + 31);
        doc.setDrawColor(...KAPOK_RED);
        doc.setLineWidth(1.5);
        doc.line(midCenterX + 27, bodyY + 27.5, midCenterX + 33, bodyY + 31);
        doc.line(midCenterX + 27, bodyY + 34.5, midCenterX + 33, bodyY + 31);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...TEXT_MUT);
        doc.text(`${toSafeAscii(fl.fromCode)} -> ${toSafeAscii(fl.toCode)}`, midCenterX, bodyY + 43, { align: 'center' });

        // Arrival
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...TEXT_MUT);
        doc.text('ARRIVAL', arrX, bodyY + 13);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(...NAVY);
        doc.text(toSafeAscii(fl.arrTime || '--:--'), arrX, bodyY + 29);

        doc.setFontSize(9.5);
        doc.setTextColor(...SKY_BLUE);
        doc.text(toSafeAscii(fl.toCode), arrX + 46, bodyY + 29);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...TEXT_BODY);
        doc.text(toSafeAscii(fl.arrDateLabel), arrX, bodyY + 42);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...TEXT_MUT);
        doc.text(arrAirportLines.slice(0, 2), arrX, bodyY + 53);
        if (fl.arrTermLong) {
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...NAVY);
            doc.text(toSafeAscii(fl.arrTermLong), arrX, bodyY + 53 + Math.min(2, arrAirportLines.length) * 9.5);
        }

        curY += cardH + 10;
    });

    curY += 6;

    // Baggage Allowance Table (Exact Checked + 7kg Hand Carry + Personal Item)
    const bagSplitX = marginL + 148;
    const bagValueW = marginR - bagSplitX - 18;
    const wrappedCheckedPrimary = [];
    bag.checkedPrimaryLines.forEach(line => {
        wrappedCheckedPrimary.push(...doc.splitTextToSize(toSafeAscii(line), bagValueW));
    });
    const wrappedCheckedSub = doc.splitTextToSize(toSafeAscii(bag.checkedSub), bagValueW);
    const wrappedCarryHead = doc.splitTextToSize(toSafeAscii(bag.carryHeadline), bagValueW);
    const wrappedCarrySub = doc.splitTextToSize(toSafeAscii(bag.carrySub), bagValueW);
    const wrappedPersHead = doc.splitTextToSize(toSafeAscii(bag.personalHeadline), bagValueW);
    const wrappedPersSub = doc.splitTextToSize(toSafeAscii(bag.personalSub), bagValueW);

    const checkedRowH = Math.max(38, 16 + wrappedCheckedPrimary.length * 11.5 + wrappedCheckedSub.length * 9.5);
    const carryRowH = Math.max(36, 15 + wrappedCarryHead.length * 11 + wrappedCarrySub.length * 9.5);
    const persRowH = Math.max(30, 13 + wrappedPersHead.length * 10.5 + wrappedPersSub.length * 9.5);
    const totalBagH = checkedRowH + carryRowH + persRowH;

    curY = ensureSpace(totalBagH + 26, curY);
    curY = drawSectionHeader('BAGGAGE ALLOWANCE', curY);

    // Row 1: Checked Baggage
    doc.setFillColor(...BG_BAG);
    doc.setDrawColor(...BORDER_BAG);
    doc.setLineWidth(0.8);
    doc.rect(marginL, curY, contentW, checkedRowH, 'FD');
    doc.setFillColor(...BG_BAG_LBL);
    doc.rect(marginL, curY, 148, checkedRowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...NAVY);
    doc.text('Checked Baggage', marginL + 8, curY + 14);

    doc.setFontSize(7);
    doc.setTextColor(...(bag.hasChecked ? GREEN : RED_WARN));
    doc.text(toSafeAscii(bag.checkedStatus), marginL + 8, curY + 26);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...(bag.hasChecked ? NAVY : RED_WARN));
    doc.text(wrappedCheckedPrimary, bagSplitX + 10, curY + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...TEXT_MUT);
    doc.text(wrappedCheckedSub, bagSplitX + 10, curY + 15 + wrappedCheckedPrimary.length * 11.5);

    curY += checkedRowH;

    // Row 2: Carry-on (Hand Carry)
    doc.setFillColor(...BG_BAG);
    doc.setDrawColor(...BORDER_BAG);
    doc.rect(marginL, curY, contentW, carryRowH, 'FD');
    doc.setFillColor(...BG_BAG_LBL);
    doc.rect(marginL, curY, 148, carryRowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...NAVY);
    doc.text('Carry-on (Hand Carry)', marginL + 8, curY + 14);

    doc.setFontSize(7);
    doc.setTextColor(...CABIN_BLUE);
    doc.text(`CABIN  |  ${toSafeAscii(bag.carryWeightDisplay.toUpperCase())}`, marginL + 8, curY + 25);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...NAVY);
    doc.text(wrappedCarryHead, bagSplitX + 10, curY + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...TEXT_MUT);
    doc.text(wrappedCarrySub, bagSplitX + 10, curY + 15 + wrappedCarryHead.length * 11);

    curY += carryRowH;

    // Row 3: Personal Item
    doc.setFillColor(...BG_BAG);
    doc.setDrawColor(...BORDER_BAG);
    doc.rect(marginL, curY, contentW, persRowH, 'FD');
    doc.setFillColor(...BG_BAG_LBL);
    doc.rect(marginL, curY, 148, persRowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...NAVY);
    doc.text('Personal Item', marginL + 8, curY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.setTextColor(...NAVY);
    doc.text(wrappedPersHead, bagSplitX + 10, curY + 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...TEXT_MUT);
    doc.text(wrappedPersSub, bagSplitX + 10, curY + 13 + wrappedPersHead.length * 10.5);

    curY += persRowH + 14;

    // Important Travel Information Box
    curY = ensureSpace(68, curY);
    doc.setFillColor(...BG_CARD);
    doc.setDrawColor(...BORDER);
    doc.rect(marginL, curY, contentW, 52, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...NAVY);
    doc.text('IMPORTANT TRAVEL INFORMATION', marginL + 10, curY + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...TEXT_MUT);
    doc.text('- Please arrive at the departure airport at least 3 hours prior to departure for check-in, baggage drop, and security.', marginL + 10, curY + 24);
    doc.text('- Passengers must present the valid passport / travel document used at booking during check-in and boarding.', marginL + 10, curY + 34);
    doc.text('- Flight coupons must be used in sequence as shown on the itinerary; otherwise carriage may be refused.', marginL + 10, curY + 44);

    curY += 66;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(123, 141, 164);
    doc.text('China Southern Airlines Co., Ltd. (CZ - 784)  |  Guangzhou Baiyun International Airport  |  www.csair.com', marginL + contentW / 2, curY, { align: 'center' });

    return doc;
}

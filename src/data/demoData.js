/**
 * MedGuard Context - Clinical Device & FDA Recall Data Engine
 * Zero-PHI by design: tracks medical equipment, lot numbers, wards, and FDA recall notices only.
 */

export const STORAGE_KEYS = {
  DEVICES: 'medguard:devices',
  RECALLS: 'medguard:recalls',
  AUDIT: 'medguard:audit',
};

const WARD_PRIORITY = {
  ICU: 1,
  ER: 2,
  'Operating Room': 3,
  Pediatrics: 4,
  Cardiology: 5,
};

/**
 * 15 realistic hospital biomedical devices across 4 clinical wards.
 * Contains zero patient data (Zero-PHI, HIPAA-safe by design).
 */
export function getDemoDevices() {
  return [
    // Alaris Infusion Pumps - LOT-INF-2026A is impacted by Class I recall REC-2026-001
    {
      id: 'DEV-001',
      serialNumber: 'INF-8100-0912',
      model: 'Alaris CareFusion 8100 Infusion Pump',
      manufacturer: 'BD CareFusion',
      lotNumber: 'LOT-INF-2026A',
      firmware: 'v4.2.1',
      ward: 'ICU',
      location: 'ICU Bed 04',
      status: 'ACTIVE',
    },
    {
      id: 'DEV-002',
      serialNumber: 'INF-8100-0918',
      model: 'Alaris CareFusion 8100 Infusion Pump',
      manufacturer: 'BD CareFusion',
      lotNumber: 'LOT-INF-2026A',
      firmware: 'v4.2.1',
      ward: 'ICU',
      location: 'ICU Bed 09',
      status: 'ACTIVE',
    },
    {
      id: 'DEV-003',
      serialNumber: 'INF-8100-0924',
      model: 'Alaris CareFusion 8100 Infusion Pump',
      manufacturer: 'BD CareFusion',
      lotNumber: 'LOT-INF-2026A',
      firmware: 'v4.2.1',
      ward: 'ER',
      location: 'ER Trauma Bay 2',
      status: 'ACTIVE',
    },
    {
      id: 'DEV-004',
      serialNumber: 'INF-8100-0931',
      model: 'Alaris CareFusion 8100 Infusion Pump',
      manufacturer: 'BD CareFusion',
      lotNumber: 'LOT-INF-2026A',
      firmware: 'v4.2.1',
      ward: 'Operating Room',
      location: 'OR Suite 3',
      status: 'QUARANTINED',
    },
    // Safe infusion pump lot (control devices not affected by recall)
    {
      id: 'DEV-005',
      serialNumber: 'INF-8100-1102',
      model: 'Alaris CareFusion 8100 Infusion Pump',
      manufacturer: 'BD CareFusion',
      lotNumber: 'LOT-INF-2026C',
      firmware: 'v4.3.0',
      ward: 'ICU',
      location: 'ICU Bed 12',
      status: 'ACTIVE',
    },
    {
      id: 'DEV-006',
      serialNumber: 'INF-8100-1109',
      model: 'Alaris CareFusion 8100 Infusion Pump',
      manufacturer: 'BD CareFusion',
      lotNumber: 'LOT-INF-2026C',
      firmware: 'v4.3.0',
      ward: 'Pediatrics',
      location: 'PICU Room 202',
      status: 'ACTIVE',
    },

    // Drager ICU Ventilators - LOT-VENT-884 is impacted by Class I recall REC-2026-002
    {
      id: 'DEV-007',
      serialNumber: 'VNT-800-4401',
      model: 'Drager Evita V800 ICU Ventilator',
      manufacturer: 'Drager Medical',
      lotNumber: 'LOT-VENT-884',
      firmware: 'v2.8.4',
      ward: 'ICU',
      location: 'ICU Bed 01',
      status: 'ACTIVE',
    },
    {
      id: 'DEV-008',
      serialNumber: 'VNT-800-4407',
      model: 'Drager Evita V800 ICU Ventilator',
      manufacturer: 'Drager Medical',
      lotNumber: 'LOT-VENT-884',
      firmware: 'v2.8.4',
      ward: 'ICU',
      location: 'ICU Bed 06',
      status: 'ACTIVE',
    },
    {
      id: 'DEV-009',
      serialNumber: 'VNT-800-4415',
      model: 'Drager Evita V800 ICU Ventilator',
      manufacturer: 'Drager Medical',
      lotNumber: 'LOT-VENT-884',
      firmware: 'v2.8.4',
      ward: 'Pediatrics',
      location: 'PICU Room 205',
      status: 'ACTIVE',
    },
    // Safe ventilator lot
    {
      id: 'DEV-010',
      serialNumber: 'VNT-800-5102',
      model: 'Drager Evita V800 ICU Ventilator',
      manufacturer: 'Drager Medical',
      lotNumber: 'LOT-VENT-901',
      firmware: 'v2.9.0',
      ward: 'Operating Room',
      location: 'OR Suite 1',
      status: 'ACTIVE',
    },

    // Zoll Defibrillators - LOT-DEF-410 is impacted by Class II recall REC-2026-003
    {
      id: 'DEV-011',
      serialNumber: 'DEF-R-7710',
      model: 'Zoll R-Series Defibrillator',
      manufacturer: 'Zoll Medical',
      lotNumber: 'LOT-DEF-410',
      firmware: 'v5.1.0',
      ward: 'ER',
      location: 'ER Crash Cart 1',
      status: 'ACTIVE',
    },
    {
      id: 'DEV-012',
      serialNumber: 'DEF-R-7719',
      model: 'Zoll R-Series Defibrillator',
      manufacturer: 'Zoll Medical',
      lotNumber: 'LOT-DEF-410',
      firmware: 'v5.1.0',
      ward: 'Operating Room',
      location: 'OR Recovery Bay',
      status: 'ACTIVE',
    },
    {
      id: 'DEV-013',
      serialNumber: 'DEF-R-8104',
      model: 'Zoll R-Series Defibrillator',
      manufacturer: 'Zoll Medical',
      lotNumber: 'LOT-DEF-415',
      firmware: 'v5.2.2',
      ward: 'Cardiology',
      location: 'Cath Lab B',
      status: 'ACTIVE',
    },

    // Philips Patient Monitors - Unaffected baseline fleet
    {
      id: 'DEV-014',
      serialNumber: 'MON-MX-3301',
      model: 'Philips IntelliVue MX800 Monitor',
      manufacturer: 'Philips Healthcare',
      lotNumber: 'LOT-MON-550',
      firmware: 'v6.0.1',
      ward: 'ICU',
      location: 'ICU Bed 02',
      status: 'ACTIVE',
    },
    {
      id: 'DEV-015',
      serialNumber: 'MON-MX-3308',
      model: 'Philips IntelliVue MX800 Monitor',
      manufacturer: 'Philips Healthcare',
      lotNumber: 'LOT-MON-550',
      firmware: 'v6.0.1',
      ward: 'ER',
      location: 'ER Triage Desk',
      status: 'ACTIVE',
    },
  ];
}

/**
 * 3 realistic FDA medical device recalls matching seeded hospital lots.
 */
export function getDemoRecalls() {
  const now = new Date().toISOString();
  return [
    {
      recallId: 'REC-2026-001',
      fdaNumber: 'Z-1042-2026',
      riskClass: 'Class I',
      deviceModel: 'Alaris CareFusion 8100 Infusion Pump',
      manufacturer: 'BD CareFusion',
      affectedLots: ['LOT-INF-2026A'],
      reason:
        'Firmware v4.2.1 battery-controller fault may cause sudden infusion interruption during critical vasopressor delivery.',
      recommendedSop: 'SOP-101: Class I Infusion Pump Quarantine Protocol',
      source: 'Demo',
      linkedIssueKey: null,
      createdAt: now,
    },
    {
      recallId: 'REC-2026-002',
      fdaNumber: 'Z-1189-2026',
      riskClass: 'Class I',
      deviceModel: 'Drager Evita V800 ICU Ventilator',
      manufacturer: 'Drager Medical',
      affectedLots: ['LOT-VENT-884'],
      reason:
        'Inspiratory pressure valve seal degradation may trigger unexpected standby mode under sustained high PEEP ventilation.',
      recommendedSop: 'SOP-204: ICU Ventilator Valve Replacement & Safety Check',
      source: 'Demo',
      linkedIssueKey: null,
      createdAt: now,
    },
    {
      recallId: 'REC-2026-003',
      fdaNumber: 'Z-1204-2026',
      riskClass: 'Class II',
      deviceModel: 'Zoll R-Series Defibrillator',
      manufacturer: 'Zoll Medical',
      affectedLots: ['LOT-DEF-410'],
      reason:
        'Battery pack internal impedance drift can reduce defibrillation discharge readiness after 18 months of charge cycling.',
      recommendedSop: 'SOP-305: Defibrillator Battery Swap & Readiness Test',
      source: 'Demo',
      linkedIssueKey: null,
      createdAt: now,
    },
  ];
}

/**
 * Matches a recall against the hospital device fleet by lot number (primary)
 * or device model substring (for live openFDA alerts without structured lot arrays).
 */
export function matchDevicesForRecall(recall, devices = []) {
  const lots = Array.isArray(recall.affectedLots)
    ? recall.affectedLots.map((l) => String(l).trim().toLowerCase()).filter(Boolean)
    : [];
  const modelQuery = String(recall.deviceModel || '').trim().toLowerCase();

  return devices.filter((device) => {
    const devLot = String(device.lotNumber || '').trim().toLowerCase();
    const devModel = String(device.model || '').trim().toLowerCase();

    if (lots.length > 0 && lots.includes(devLot)) {
      return true;
    }
    if (lots.length === 0 && modelQuery.length >= 5) {
      return devModel.includes(modelQuery) || modelQuery.includes(devModel);
    }
    return false;
  });
}

/**
 * Calculates clinical blast radius & containment metrics for a single recall.
 */
export function computeRecallBlastRadius(recall, devices = []) {
  const matched = matchDevicesForRecall(recall, devices);
  const totalMatched = matched.length;
  const quarantinedCount = matched.filter((d) => d.status === 'QUARANTINED').length;
  const replacedCount = matched.filter((d) => d.status === 'REPLACED').length;
  const containedCount = quarantinedCount + replacedCount;
  const activeAtRiskCount = matched.filter((d) => d.status === 'ACTIVE').length;

  const containmentPercent =
    totalMatched === 0 ? 100 : Math.round((containedCount / totalMatched) * 100);

  // Deduplicate wards and sort highest clinical acuity (ICU, ER) first
  const wardSet = [...new Set(matched.map((d) => d.ward))];
  wardSet.sort((a, b) => (WARD_PRIORITY[a] || 99) - (WARD_PRIORITY[b] || 99));

  return {
    matchedDevices: matched,
    totalMatched,
    quarantinedCount,
    replacedCount,
    containedCount,
    activeAtRiskCount,
    containmentPercent,
    affectedWards: wardSet,
  };
}

/**
 * Fetches live medical device recalls from the public openFDA API.
 * Never throws unhandled exceptions; returns { ok, recalls, message }.
 */
export async function fetchLiveOpenFdaRecalls(fetchFn) {
  const endpoint = 'https://api.fda.gov/device/recall.json?limit=5';
  try {
    const response = await fetchFn(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      return {
        ok: false,
        recalls: [],
        message: `openFDA returned HTTP ${response.status}. Kept existing local recall dataset.`,
      };
    }

    const data = await response.json();
    const results = Array.isArray(data?.results) ? data.results : [];

    const parsed = results.slice(0, 4).map((item, idx) => {
      const fdaId =
        item.product_res_number ||
        item.res_event_number ||
        item.cfres_id ||
        `FDA-LIVE-${Date.now()}-${idx}`;
      const rawDesc = String(item.product_description || 'Medical Device (openFDA Notice)');
      const shortModel = rawDesc.split(',')[0].slice(0, 68).trim();
      const reason = String(
        item.reason_for_recall ||
          item.root_cause_description ||
          'Manufacturer corrective action / field safety notice.'
      ).slice(0, 220);

      // Map openFDA action/status text into a readable risk class when not explicit
      let riskClass = 'Class II';
      const combinedText = `${reason} ${item.action || ''}`.toLowerCase();
      if (
        combinedText.includes('death') ||
        combinedText.includes('serious injury') ||
        combinedText.includes('life') ||
        combinedText.includes('stop') ||
        combinedText.includes('ventilat')
      ) {
        riskClass = 'Class I';
      }

      return {
        recallId: `FDA-${String(fdaId).replace(/[^A-Za-z0-9-]/g, '').slice(0, 18)}`,
        fdaNumber: String(fdaId),
        riskClass,
        deviceModel: shortModel || 'Medical Device',
        manufacturer: String(item.recalling_firm || 'Registered OEM').slice(0, 48),
        affectedLots: [],
        reason,
        recommendedSop: 'SOP-101: General Clinical Device Recall Verification',
        source: 'openFDA',
        linkedIssueKey: null,
        createdAt: item.event_date_initiated || new Date().toISOString(),
      };
    });

    return {
      ok: true,
      recalls: parsed,
      message: `Synced ${parsed.length} live medical device recall(s) from openFDA.`,
    };
  } catch (err) {
    return {
      ok: false,
      recalls: [],
      message: `Could not reach openFDA (${err.message}). Local hospital dataset remains active.`,
    };
  }
}

/* VIM reader for the house checker (check.html).
   VIM is an open file format for building models (https://github.com/vimaec/vim-format, MIT licence), exported
   from Revit with the free VIM exporter. This reader turns a .vim file into the same design facts and report input
   as assets/ifc.js, using Revit's own parameters (Actual Riser Height, Actual Tread Depth, Railing Height...).
   It needs the vim-format library, loaded on demand from assets/vendor/vim-format.js (window.VimFormat).
   Values in a VIM file are Revit's internal units: feet for lengths, square feet for areas.
   Facts Revit has no parameter for come from OpenBEP shared parameters (OB_Headroom, OB_Window_OpeningClearArea,
   OB_Window_OpeningClearDimensionMin, OB_Guard_InfillOpeningMax, OB_SmokeAlarm_Interconnected, OB_Room_Use, OB_Room_Sleeping...). Older models can
   still use parameters named after the facts in data/code/facts.json (stair_width, headroom, guard_gap, drop), in mm. */
(function (root) {
  const VERSION = '1.0.0';
  const FT = 304.8, FT2 = 0.09290304;
  // Zoning: OpenBEP project parameter -> fact the zoning rules read (data/code/zoning.json lists the same pairs, and
  // tools/test_zoning.js checks that they match). kind: text, number, m (a length in metres), m2 (an area).
  const ZONING_PARAMS = [['zone_code', 'OB_Zoning_Zone', 'text'], ['zone_uses', 'OB_Zoning_Uses', 'text'],
    ['zone_dwellings_min', 'OB_Zoning_DwellingUnitsMin', 'number'], ['zone_dwellings_max', 'OB_Zoning_DwellingUnitsMax', 'number'],
    ['zone_storeys_min', 'OB_Zoning_StoreysMin', 'number'], ['zone_storeys_max', 'OB_Zoning_StoreysMax', 'number'],
    ['zone_height_max', 'OB_Zoning_HeightMax', 'm'], ['zone_coverage_min', 'OB_Zoning_LotCoverageMin', 'number'], ['zone_coverage_max', 'OB_Zoning_LotCoverageMax', 'number'],
    ['zone_setback_front_min', 'OB_Zoning_SetbackFront', 'm'], ['zone_setback_side_min', 'OB_Zoning_SetbackSide', 'm'], ['zone_setback_rear_min', 'OB_Zoning_SetbackRear', 'm'],
    ['building_height', 'OB_Building_Height', 'm'], ['lot_area', 'OB_SiteArea', 'm2']];
  const r1 = v => Math.round(v * 10) / 10;

  // The columns the reader needs, by name. read() takes them from a .vim file with vim-format; a host that already
  // has the model open (the VIM Flex workflow, which queries it in SQL) can pass the same columns to build().
  const COLUMNS = [['catName', 'category', 'Name'], ['elCat', 'element', 'CategoryIndex'], ['elName', 'element', 'Name'], ['elId', 'element', 'Id'], ['elLevel', 'element', 'LevelIndex'], ['elRoom', 'element', 'RoomIndex'], ['elUid', 'element', 'UniqueId'],
    ['lvEl', 'level', 'ElementIndex'], ['lvElev', 'level', 'Elevation'], ['roomEl', 'room', 'ElementIndex'],
    ['fiEl', 'familyInstance', 'ElementIndex'], ['fiType', 'familyInstance', 'FamilyTypeIndex'], ['fiFrom', 'familyInstance', 'FromRoomIndex'], ['fiTo', 'familyInstance', 'ToRoomIndex'], ['ftEl', 'familyType', 'ElementIndex'],
    ['pEl', 'parameter', 'ElementIndex'], ['pVal', 'parameter', 'Value'], ['pDesc', 'parameter', 'ParameterDescriptorIndex'], ['dName', 'parameterDescriptor', 'Name'], ['dType', 'parameterDescriptor', 'ParameterType'],
    ['dGuid', 'parameterDescriptor', 'Guid'], ['dShared', 'parameterDescriptor', 'IsShared'], ['dInst', 'parameterDescriptor', 'IsInstance'], ['dStorage', 'parameterDescriptor', 'StorageType'],
    ['sysEl', 'system', 'ElementIndex'], ['esSys', 'elementInSystem', 'SystemIndex'], ['esEl', 'elementInSystem', 'ElementIndex']];

  async function read(buffer, fileName, opts = {}) {
    const t0 = Date.now();
    const V = root.VimFormat || globalThis.VimFormat;
    if (!V) throw new Error('The VIM reader did not load.');
    const doc = await V.VimDocument.createFromBfast(new V.BFast({ buffer }));
    if (!doc || !doc.element) throw new Error('This is not a VIM file, or it holds no building data.');
    const all = async (t, col) => (doc[t] && doc[t]['getAll' + col]) ? (await doc[t]['getAll' + col]()) || [] : [];
    const vals = await Promise.all(COLUMNS.map(([, t, c]) => all(t, c)));
    const out = build(Object.fromEntries(COLUMNS.map(([k], i) => [k, vals[i]])), fileName, opts);
    out.ms = Date.now() - t0;
    return out;
  }

  // cols: one array per entry of COLUMNS, indexed as in the VIM tables (element index, level index...). Missing columns count as empty.
  function build(cols, fileName, opts = {}) {
    const t0 = Date.now();
    const { catName, elCat, elName, elId, elLevel, elRoom, elUid, lvEl, lvElev, roomEl, fiEl, fiType, fiFrom, fiTo, ftEl, pEl, pVal, pDesc, dName, dType, sysEl, esSys, esEl } = Object.fromEntries(COLUMNS.map(([k]) => [k, cols[k] || []]));
    const n = elCat.length;
    const cat = i => catName[elCat[i]] || '';
    const name = i => elName[i] || '';
    const gid = i => 'vim-' + String(elId[i] ?? i);

    // parameters by element: name -> { raw, shown, type }
    const params = new Map();
    for (let i = 0; i < pEl.length; i++) {
      const e = pEl[i]; if (e < 0) continue;
      const v = pVal[i] ?? '', k = v.indexOf('|');
      let m = params.get(e); if (!m) params.set(e, m = {});
      m[dName[pDesc[i]]] = { raw: k >= 0 ? v.slice(0, k) : v, shown: k >= 0 ? v.slice(k + 1) : v, type: dType[pDesc[i]] || '' };
    }
    const typeEl = new Map(); for (let i = 0; i < fiEl.length; i++) if (fiType[i] >= 0) typeEl.set(fiEl[i], ftEl[fiType[i]]);
    // a window or door's From/To room (Revit fills these on family instances even where the element's own RoomIndex is empty)
    const sideRooms = new Map(); for (let i = 0; i < fiEl.length; i++) { const r = [fiFrom[i], fiTo[i]].filter(x => x !== null && x !== undefined && x >= 0); if (r.length) sideRooms.set(fiEl[i], r); }
    const inRoom = (e, ri) => elRoom[e] === ri || (sideRooms.get(e) || []).includes(ri);
    const P0 = (e, nm) => (params.get(e) || {})[nm] || (typeEl.has(e) ? (params.get(typeEl.get(e)) || {})[nm] : undefined);
    // OpenBEP names put the subject first since Builder v0.85 (OB_Room_Use, was OB_Room_Use). A model made before still
    // carries the old names: they are read too, and the report says which to rename. Table written by tools/openbep_rename.py.
    // LEGACY-NAMES-BEGIN
    const LEGACY = {"OB_AirHandler_AirflowOutdoorMin":["OB_MinimumOutdoorAirflow"],"OB_AirHandler_AirflowSupplyDesign":["OB_DesignSupplyAirflow"],"OB_AirHandler_CapacityCoolingTotal":["OB_TotalCoolingCapacity"],"OB_AirHandler_PressureStaticExternal":["OB_ExternalStaticPressure"],"OB_AirLeakageRate":["OB_AirLeakageRate_Lsm2"],"OB_AirTerminal_NoiseCriterion":["OB_NoiseCriterionAtDesignFlow"],"OB_Appliance_ClearanceToCombustibles":["OB_ClearanceToCombustibles"],"OB_Appliance_TemperatureSurfaceMax":["OB_SurfaceTemperatureMax"],"OB_BaggageSystem_ThroughputDesign":["OB_DesignThroughput"],"OB_Boiler_TemperatureSupplyDesign":["OB_DesignSupplyTemperature"],"OB_Bridge_LoadLiveDesignCode":["OB_DesignCodeAndLiveLoad"],"OB_Building_AirChangesAt50Pa":["OB_AirChangesAt50Pa"],"OB_Building_Area":["OB_BuildingArea","OB_BuildingArea_m2"],"OB_Building_DwellingUnit":["OB_DwellingUnit"],"OB_Building_DwellingUnits":["OB_DwellingUnits"],"OB_Building_Height":["OB_BuildingHeight"],"OB_Building_SmokeAlarmsModelled":["OB_SmokeAlarmsModelled"],"OB_Building_StoreyAboveGrade":["OB_StoreyAboveGrade"],"OB_Building_StoreysAboveGrade":["OB_StoreysAboveGrade"],"OB_Building_SuiteSecondary":["OB_SecondarySuite"],"OB_Ceiling_GypsumType":["OB_GypsumType"],"OB_Code_Applicable":["OB_ApplicableCode"],"OB_Code_Part":["OB_CodePart"],"OB_Conductor_ClearanceGroundMin":["OB_MinimumClearanceToGround"],"OB_Conductor_SagDesign":["OB_DesignSag"],"OB_Conductor_TensionDesign":["OB_DesignTension"],"OB_CoolingTower_TemperatureWetBulbDesign":["OB_DesignWetBulbTemperature"],"OB_Culvert_DepthClear":["OB_CulvertClearDepth"],"OB_Damper_AirflowNominal":["OB_NominalAirflow"],"OB_Damper_RatingDynamicStatic":["OB_DynamicStaticRating"],"OB_Door_ClearWidth":["OB_ClearWidth"],"OB_Door_ForcedEntryResistant":["OB_ForcedEntryResistant"],"OB_Door_GlazingArea":["OB_GlazedArea"],"OB_Door_HoldOpenDevice":["OB_HoldOpenDevice"],"OB_Door_ThresholdHeight":["OB_ThresholdHeight"],"OB_Door_Weatherstripped":["OB_Weatherstripped"],"OB_Door_WidthClear":["OB_ClearOpeningWidth","OB_Door_ClearWidth"],"OB_Element_VoltageRatedMax":["OB_RatedMaximumVoltage"],"OB_Element_VoltageSystemNominal":["OB_NominalSystemVoltage"],"OB_Element_WeightGross":["OB_GrossWeight"],"OB_Elevator_CarDepthClear":["OB_CarClearDepth"],"OB_Elevator_CarHeightClear":["OB_CarClearHeight"],"OB_Elevator_CarWidthClear":["OB_CarClearWidth"],"OB_Elevator_LoadRated":["OB_RatedLoad"],"OB_Elevator_PassengersRated":["OB_RatedPassengers"],"OB_Elevator_SpeedRated":["OB_RatedSpeed"],"OB_Equipment_DepthWater":["OB_WaterDepth"],"OB_ExteriorWall_CladdingCombustible":["OB_CombustibleCladding"],"OB_ExteriorWall_DistanceLimiting":["OB_LimitingDistance","OB_LimitingDistance_m"],"OB_Fan_PressureStatic":["OB_StaticPressure"],"OB_Fan_SpeedNominal":["OB_NominalSpeedRpm"],"OB_FireAlarmDevice_DetectorType":["OB_DetectorType"],"OB_FireAlarmDevice_SignalAudiblePattern":["OB_AudibleSignalPattern"],"OB_Floor_FramingSpacing":["OB_FramingSpacing"],"OB_Floor_GypsumType":["OB_GypsumType"],"OB_Floor_LoadLiveDesign":["OB_DesignLiveLoad"],"OB_Floor_ResistanceSlip":["OB_SlipResistance"],"OB_Floor_SeparatesSuites":["OB_SeparatesSuites"],"OB_Floor_SoilGasBarrier":["OB_SoilGasBarrier"],"OB_Footing_ResistanceBearingDesign":["OB_DesignBearingResistance"],"OB_Furniture_DimensionsNominal":["OB_NominalDimensions"],"OB_Generator_OutputRated":["OB_RatedOutput"],"OB_Grounding_ResistanceMeasured":["OB_MeasuredGroundResistance"],"OB_Guard_Climbable":["OB_Climbable"],"OB_Guard_InfillOpeningMax":["OB_Guard_InfillMaxOpening","OB_InfillMaxOpening"],"OB_Guard_LoadLineDesign":["OB_DesignLineLoad","OB_DesignLoad_kNm"],"OB_HeatExchanger_FlowPrimaryDesign":["OB_DesignFlowPrimary"],"OB_HeatExchanger_FlowSecondaryDesign":["OB_DesignFlowSecondary"],"OB_IIC":["OB_IIB"],"OB_ListingCertification":["OB_DetectorListing"],"OB_Material_PermeanceVapour":["OB_VapourPermeance"],"OB_Pile_ResistanceAxialDesign":["OB_DesignAxialResistance"],"OB_PlumbingFixture_LengthNominal":["OB_NominalLength"],"OB_PlumbingFixture_WidthNominal":["OB_NominalWidth"],"OB_PowerTransformer_PowerRatedByCoolingMode":["OB_RatedPowerByCoolingMode"],"OB_Pump_HeadDesign":["OB_DesignHead"],"OB_RailSignal_DistanceSightingRequired":["OB_RequiredSightingDistance"],"OB_Ramp_ResistanceSlip":["OB_SlipResistance"],"OB_Rebar_MassTotal":["OB_TotalMass"],"OB_Road_SpeedDesign":["OB_DesignSpeed"],"OB_Roof_FramingSpacing":["OB_FramingSpacing"],"OB_Room_AreaFloorGross":["OB_GrossFloorArea"],"OB_Room_ClearWidth":["OB_ClearWidth"],"OB_Room_DepthWater":["OB_WaterDepth"],"OB_Room_FireGrowthRate":["OB_FireGrowthRate"],"OB_Room_FireLoadDensity":["OB_FireLoadDensity"],"OB_Room_IlluminanceRequired":["OB_RequiredIlluminance"],"OB_Room_Sleeping":["OB_SleepingRoom"],"OB_Room_Suite":["OB_SuiteId"],"OB_Room_Use":["OB_RoomUse"],"OB_Room_WidthClear":["OB_Room_ClearWidth"],"OB_SiteArea":["OB_LotArea_m2"],"OB_Site_ElevationGrade":["OB_GradeElevation","OB_GradeElevation_mm"],"OB_Site_FireStationDriveTime":["OB_FireStationDriveTime"],"OB_Site_Municipality":["OB_Municipality"],"OB_Site_ProvinceTerritory":["OB_ProvinceTerritory"],"OB_SmokeAlarm_Interconected":["OB_Interconected"],"OB_SmokeAlarm_Interconnected":["OB_Interconnected"],"OB_Sprinkler_ResponseTimeIndex":["OB_ResponseTimeIndex"],"OB_Stair_ResistanceSlip":["OB_SlipResistance"],"OB_SurgeArrester_VoltageOperatingContinuousMax":["OB_MaximumContinuousOperatingVoltage"],"OB_Switchgear_CurrentContinuousRated":["OB_RatedContinuousCurrent"],"OB_TerminalUnit_AirflowRange":["OB_MinimumMaximumAirflow"],"OB_Transformer_PowerApparentRated":["OB_RatedApparentPower"],"OB_Valve_BackflowPreventionType":["OB_BackflowPreventionType"],"OB_Wall_FramingSpacing":["OB_FramingSpacing"],"OB_Wall_GypsumType":["OB_GypsumType"],"OB_Wall_SeparatesSuites":["OB_SeparatesSuites"],"OB_Window_Egress":["OB_EgressWindow"],"OB_Window_ForcedEntryResistant":["OB_ForcedEntryResistant"],"OB_Window_OpeningClearArea":["OB_ClearOpeningArea","OB_Window_ClearOpeningArea"],"OB_Window_OpeningClearDimensionMin":["OB_ClearOpeningMinDimension","OB_Window_ClearOpeningMinDimension"],"OB_Zoning_Bylaw":["OB_ZoningBylaw"],"OB_Zoning_DwellingUnitsMax":["OB_DwellingUnitsMax"],"OB_Zoning_DwellingUnitsMin":["OB_DwellingUnitsMin"],"OB_Zoning_HeightMax":["OB_HeightMax","OB_MaxBuildingHeight_m"],"OB_Zoning_LotCoverageMax":["OB_LotCoverageMax","OB_MaxLotCoverage_pct"],"OB_Zoning_LotCoverageMin":["OB_LotCoverageMin"],"OB_Zoning_SetbackFront":["OB_FrontSetback_m","OB_SetbackFront"],"OB_Zoning_SetbackRear":["OB_RearSetback_m","OB_SetbackRear"],"OB_Zoning_SetbackSide":["OB_SetbackSide","OB_SideSetback_m"],"OB_Zoning_StoreysMax":["OB_MaxStoreys","OB_StoreysMax"],"OB_Zoning_StoreysMin":["OB_StoreysMin"],"OB_Zoning_Uses":["OB_ZoneUses"],"OB_Zoning_Zone":["OB_ZoneCode"]};
    // LEGACY-NAMES-END
    const oldNames = new Map();
    const P = (e, nm) => { const p = P0(e, nm); if (p || !LEGACY[nm]) return p; for (const o of LEGACY[nm]) { const q = P0(e, o); if (q) { oldNames.set(o, nm); return q; } } };
    // IFC-sourced VIMs name categories by IFC class (IfcWindow); Revit's IFC export keeps the Revit category as a "Category" parameter.
    const rcat = i => { const c = cat(i); if (!/^Ifc/.test(c)) return c; const p = P(i, 'Category'); return p && p.raw ? String(p.shown || p.raw) : c; };
    const num = p => { if (!p) return undefined; const x = parseFloat(p.raw); return isFinite(x) ? x : undefined; };
    // A VIM made from IFC (ifc2vim) keeps IFC property values as they were written, untyped and in the IFC file's
    // length unit (Revit's IFC export writes mm), so an untyped length there is not in feet.
    const fromIfc = catName.some(c => /^Ifc/.test(c || ''));
    const len = (e, nm) => { const p = P(e, nm); const x = num(p); return x === undefined ? undefined : /length|distance/i.test(p.type) ? r1(x * FT) : !p.type ? (fromIfc ? r1(x) : r1(x * FT)) : x; };
    // OpenBEP names come first; the older fact-named parameters still work. A Revit Length or Area parameter is stored in
    // feet or square feet, so it is converted; a number parameter is taken as already in mm or m2.
    const OB = { headroom: 'OB_Headroom', window_opening_area: 'OB_Window_OpeningClearArea', window_opening_min_side: 'OB_Window_OpeningClearDimensionMin', guard_gap: 'OB_Guard_InfillOpeningMax', interconnected: 'OB_SmokeAlarm_Interconnected' };
    // A value that does not fit the fact (text in a length, "Maybe" in a yes/no) is dropped and reported, so the rule
    // says "missing information" instead of comparing a string with a number.
    const BOOL = new Set(['hardwired', 'battery_backup', 'on_ceiling', 'interconnected']), TEXT = new Set(['listed_standard']);
    const bad = new Map();
    const obc = (e, fact) => {
      for (const nm of [OB[fact], fact, 'OBC ' + fact, 'OpenBuildingCode.' + fact]) {
        if (!nm) continue; const p = P(e, nm); if (!p || p.raw === '') continue;
        if (TEXT.has(fact)) return p.raw;
        const x = parseFloat(p.raw), raw = String(p.raw).trim();
        if (BOOL.has(fact)) {
          if (/^(true|yes|oui|1)$/i.test(raw)) return true;
          if (/^(false|no|non|0)$/i.test(raw)) return false;
        } else if (isFinite(x) && /^-?[\d.]+(e-?\d+)?$/i.test(raw)) {
          if (/area/i.test(p.type)) return Math.round(x * FT2 * 1000) / 1000;
          if (/length|distance/i.test(p.type)) return r1(x * FT);
          return x;
        }
        const k = nm + ' = "' + (p.shown || p.raw) + '"'; bad.set(k, (bad.get(k) || 0) + 1);
        return undefined;
      }
      return undefined;
    };
    const via = fact => OB[fact] ? `Parameter ${OB[fact]} (or the older ${fact})` : 'Parameter ' + fact;
    const typeName = e => typeEl.has(e) ? name(typeEl.get(e)) : '';

    const prov = {}; const note = (id, f, from, t) => { (prov[id] = prov[id] || {})[f] = { from, note: t }; };
    const warnings = [];
    const ov = opts.overrides || {};
    const base = {}, baseProv = {};
    const setBase = (k, v, from, t) => { if (ov[k] !== undefined && ov[k] !== null && ov[k] !== '') { base[k] = ov[k]; baseProv[k] = { from: 'user', note: 'You set this', was: v !== undefined ? { v, from, note: t } : null }; } else if (v !== undefined) { base[k] = v; baseProv[k] = { from, note: t }; } };
    // OpenBEP project parameters (OB_...), as in assets/ifc.js: on Project Information first, else on any element
    const projFirst = [...params.keys()].sort((a, b) => (/project information|informations sur le projet/i.test(cat(b)) ? 1 : 0) - (/project information|informations sur le projet/i.test(cat(a)) ? 1 : 0));
    const pp1 = nm => { for (const e of projFirst) { const p = params.get(e)[nm]; if (p && p.raw !== '') return { v: /bool|yes/i.test(p.type) && /^[01]$/.test(p.raw) ? p.raw === '1' : p.raw, key: nm, e }; } };
    const ALIAS = { OB_SiteAddress: ['Project Address', 'OB_SiteAddress', 'OB_ProjectAddress'] };
    const pp = nm => { for (const k of ALIAS[nm] || [nm]) { const r = pp1(k); if (r) return r; } for (const o of LEGACY[nm] || []) { const r = pp1(o); if (r) { oldNames.set(o, nm); return r; } } };
    const yes = v => v === true || v === 1 || /^(true|yes|oui|1)$/i.test(String(v).trim());
    const where = r => r.key + (/project information/i.test(cat(r.e)) ? ' on the project' : ' in the model');
    const ppMO = pp('OB_MajorOccupancy');
    const ppG = ppMO && (/\b([A-F][1-4]?)\b/.exec(String(ppMO.v).replace(/group|groupe/i, '').trim().toUpperCase()) || /resid/i.test(ppMO.v) && [0, 'C'] || [])[1];
    if (ppG) setBase('group', ppG, 'obc', where(ppMO)); else setBase('group', 'C', 'assumed', 'Assumed residential (Group C): this demo checks houses');
    setBase('occupancy', base.group === 'C' ? 'residential' : ['F1', 'F2', 'F3'].includes(base.group) ? 'industrial' : 'other', ppG ? 'derived' : 'assumed', 'From the major occupancy group');
    const ppDU = pp('OB_Building_DwellingUnits');
    if (ppDU && Number(ppDU.v) > 0) setBase('dwelling_units', Number(ppDU.v), 'obc', where(ppDU)); else setBase('dwelling_units', 1, 'assumed', 'Assumed one home: a VIM file does not say how many');
    const ppSS = pp('OB_Building_SecondarySuite');
    if (ppSS) setBase('secondary_suite', yes(ppSS.v), 'obc', where(ppSS)); else setBase('secondary_suite', false, 'assumed', 'Assumed none');
    if (base.secondary_suite && base.dwelling_units !== 2) { base.dwelling_units = 2; baseProv.dwelling_units = { from: 'derived', note: 'A house with a secondary suite holds two homes' }; }
    base.is_house = base.dwelling_units === 1 || (base.dwelling_units === 2 && base.secondary_suite === true);
    baseProv.is_house = { from: 'derived', note: base.is_house ? (base.secondary_suite ? 'A house with a secondary suite' : 'One home') : base.dwelling_units + ' homes: not a single house' };
    if (ov.stairs_shared !== undefined && ov.stairs_shared !== null) { base.serves_one_home = !ov.stairs_shared; baseProv.serves_one_home = { from: 'user', note: 'You set this' }; }
    else setBase('serves_one_home', base.is_house && !base.secondary_suite, 'derived', base.is_house && !base.secondary_suite ? 'The building is one home' : 'The building holds more than one home');
    setBase('homes_served', base.is_house ? (base.secondary_suite ? 2 : 1) : base.dwelling_units, 'derived', 'Homes in the building');
    let spk; for (const [e, ps] of params) if (ps.OB_Sprinklered || ps.sprinklered) { const p = ps.OB_Sprinklered || ps.sprinklered; spk = /^(true|1|yes)$/i.test(String(p.raw)); break; }
    if (spk !== undefined) setBase('sprinklered', spk, 'ifc', 'OpenBEP parameter OB_Sprinklered'); else setBase('sprinklered', false, 'assumed', 'Assumed not sprinklered');
    setBase('service_only', false, 'assumed', 'Assumed the stairs serve living space, not only service rooms');

    // levels that are storeys
    const ROOF = /roof|toit|t\.?\s?o\.?\s|top of|footing|parapet|ridge|plate/i;
    const levels = lvEl.map((e, li) => ({ li, e, name: name(e), elev: r1((lvElev[li] || 0) * FT), story: (P(e, 'Building Story') || {}).raw })).filter(l => l.e >= 0);
    const storeys = levels.filter(l => l.story !== '0' && !ROOF.test(l.name)).sort((a, b) => a.elev - b.elev);
    const above = storeys.filter(l => l.elev >= -300);
    const ppST = pp('OB_Building_StoreysAboveGrade');
    if (ppST && Number(ppST.v) > 0) setBase('storeys', Number(ppST.v), 'obc', where(ppST));
    else setBase('storeys', above.length || undefined, 'derived', `Counted ${above.length} building storeys at or above ground level`);
    // building facts given as parameters on any element (models converted from IFC put them on the building)
    let bArea; for (const [e, ps] of params) if (ps.building_area || ps['OBC building_area']) { bArea = obc(e, 'building_area'); break; }
    const ppBA = pp('OB_Building_Area');
    if (ppBA && Number(ppBA.v) > 0) setBase('building_area', Number(ppBA.v), 'obc', where(ppBA));
    else if (typeof bArea === 'number') setBase('building_area', bArea, 'obc', 'Parameter building_area'); else setBase('building_area', undefined);
    const levelOf = i => elLevel[i];

    // rooms
    const BED = /(bed ?room|bdrm|sleeping|chambre|\bbr ?\d|dormitor)/i, HALL = /(hall|corridor|couloir|passage|landing|palier)/i;
    // OpenBEP first: OB_Room_Sleeping (yes/no) and OB_Room_Use (Bedroom, Hallway, ...). The room name is only a fallback.
    const roomKind = e => {
      const sp = P(e, 'OB_Room_Sleeping'), up = P(e, 'OB_Room_Use'), use = up && up.raw !== '' ? String(up.shown || up.raw) : '';
      const sleep = sp && sp.raw !== '' ? /^(1|true|yes|oui)$/i.test(String(sp.raw).trim()) : undefined, lbl = name(e);
      if (sleep !== undefined || use) return { bedroom: sleep ?? /^bedroom$/i.test(use), hall: !sleep && /(hallway|corridor|couloir)/i.test(use), how: 'OpenBEP' };
      return { bedroom: BED.test(lbl), hall: !BED.test(lbl) && HALL.test(lbl), how: 'name' };
    };
    const rooms = roomEl.map((e, ri) => ({ ri, e, label: (/^IfcSpace$/.test(cat(e)) && P(e, 'Name') && P(e, 'Name').raw) ? String(P(e, 'Name').raw) : name(e), level: elLevel[e] })).filter(r => r.e >= 0).map(r => ({ ...r, ...roomKind(r.e) }));
    const byName = rooms.filter(r => r.how === 'name').length;
    if (byName) warnings.push(`${byName} of ${rooms.length} rooms have no OB_Room_Use or OB_Room_Sleeping, so bedrooms and hallways in them were guessed from the room name.`);

    // smoke alarms
    const SMOKE = /smoke|fum[ée]e|d[ée]tecteur/i;
    const alarmCats = /fire alarm|security|electrical fixture|communication|generic|specialty|data device|nurse/i;
    const alarms = [];
    for (let i = 0; i < n; i++) if (alarmCats.test(rcat(i)) && (SMOKE.test(name(i)) || SMOKE.test(typeName(i))) && typeEl.has(i)) alarms.push({ i, room: elRoom[i], level: levelOf(i), name: name(i) });
    const sysOf = new Map(); for (let k = 0; k < esEl.length; k++) { if (!sysOf.has(esEl[k])) sysOf.set(esEl[k], new Set()); sysOf.get(esEl[k]).add(esSys[k]); }

    const elements = [];
    const parts = {};
    const add = (kind, id, label, facts, pts) => { if (pts) parts[id] = pts.filter(x => x >= 0); prov[id] = { ...baseProv, ...(prov[id] || {}) }; elements.push({ id, kind, label, source: { kind: 'revit', file: fileName || 'model.vim' }, facts: { ...base, ...facts } }); };

    // home
    const hid = 'vim-home', hf = { home: true, alarm_count: alarms.length, off_grid: false };
    note(hid, 'alarm_count', 'ifc', `${alarms.length} smoke alarm${alarms.length === 1 ? '' : 's'} found (devices named smoke alarm or smoke detector)`);
    note(hid, 'off_grid', 'assumed', 'Assumed the building has electricity');
    const every = (f) => { const v = alarms.map(a => obc(a.i, f)); return v.length && v.every(x => x === true || x === 1) ? true : v.some(x => x === false || x === 0) ? false : undefined; };
    const L = alarms.length && alarms.every(a => /S531/i.test(String(obc(a.i, 'listed_standard') || (P(a.i, 'Description') || {}).shown || ''))) ? true : undefined;
    if (L !== undefined) { hf.alarms_listed = L; note(hid, 'alarms_listed', 'obc', 'Every alarm names CAN/ULC-S531'); }
    for (const [f, k] of [['alarms_hardwired', 'hardwired'], ['alarms_battery_backup', 'battery_backup'], ['alarms_on_ceiling', 'on_ceiling'], ['alarms_interconnected', 'interconnected']]) { const v = every(k); if (v !== undefined) { hf[f] = v; note(hid, f, 'obc', `${via(k)} on each alarm`); } }
    if (alarms.length >= 2 && hf.alarms_interconnected === undefined) {
      const sets = alarms.map(a => sysOf.get(a.i) || new Set()); const shared = [...sets[0]].filter(s => sets.every(x => x.has(s)));
      if (shared.length) { hf.alarms_interconnected = true; note(hid, 'alarms_interconnected', 'derived', 'All alarms belong to one system in the model'); }
    }
    // zoning: the zone's limits, and the building's height and lot, from OpenBEP project parameters
    for (const [fact, nm, kind] of ZONING_PARAMS) {
      const r = pp(nm); if (!r) continue;
      const t = (P(r.e, nm) || {}).type || '';
      let v = r.v;
      if (kind === 'text') v = String(v).trim();
      else {
        const x = parseFloat(v);
        if (!isFinite(x)) { const k = nm + ' = "' + v + '"'; bad.set(k, (bad.get(k) || 0) + 1); continue; }
        // Revit stores lengths in feet and areas in square feet; an untyped length from an IFC file is in mm when large
        v = kind === 'm' ? (/length|distance/i.test(t) ? x * FT / 1000 : !t && fromIfc && x > 300 ? x / 1000 : x) : kind === 'm2' && /area/i.test(t) ? x * FT2 : x;
        v = Math.round(v * 1000) / 1000;
      }
      hf[fact] = v; note(hid, fact, 'obc', where(r));
    }
    if (hf.building_height === undefined) {
      const roofs = levels.filter(l => /roof|toit/i.test(l.name)), first = above[0];
      if (roofs.length && first) { const top = Math.max(...roofs.map(l => l.elev)); hf.building_height = Math.round(top - first.elev) / 1000; note(hid, 'building_height', 'derived', `From the ${first.name} level to the highest roof level (${roofs.find(l => l.elev === top).name}); the by-law may measure from the ground`); }
    }
    if (hf.lot_area > 0 && base.building_area > 0) { hf.lot_coverage = Math.round(base.building_area / hf.lot_area * 1000) / 10; note(hid, 'lot_coverage', 'derived', `Building area ${base.building_area} m² on a lot of ${hf.lot_area} m²`); }
    add('home', hid, 'The whole house', hf);

    // storeys
    for (const st of storeys) {
      const rs = rooms.filter(r => r.level === st.li);
      if (rooms.length && !rs.length) continue;
      const id = gid(st.e), f = { storey: true };
      const here = alarms.filter(a => a.level === st.li || (a.room >= 0 && rooms.find(r => r.ri === a.room && r.level === st.li)));
      f.alarm_on_storey = here.length > 0; note(id, 'alarm_on_storey', 'ifc', here.length ? `${here.length} alarm(s) on this level` : 'No smoke alarm found on this level');
      if (rooms.length) {
        const beds = rs.filter(r => r.bedroom); f.storey_has_bedrooms = beds.length > 0;
        note(id, 'storey_has_bedrooms', 'derived', beds.length ? `Bedrooms (${beds.some(b => b.how === 'name') ? 'some guessed from the name' : 'OB_Room_Sleeping / OB_Room_Use'}): ${beds.map(b => b.label).join(', ')}` : 'No room on this level is a bedroom');
        const halls = rs.filter(r => r.hall);
        if (beds.length && halls.length) { const inHall = here.filter(a => halls.some(h => h.ri === a.room)); f.alarm_between_bedrooms = inHall.length > 0; note(id, 'alarm_between_bedrooms', 'derived', inHall.length ? 'Alarm in the hallway' : `No alarm in the hallway (${halls.map(h => h.label).join(', ')})`); }
      }
      add('storey', id, st.name, f);
    }
    if (!rooms.length) warnings.push('The model has no rooms, so bedrooms and hallways could not be found. Place Revit rooms (with names such as Bedroom) before exporting.');

    // bedrooms
    const windows = []; for (let i = 0; i < n; i++) if (/^windows$/i.test(rcat(i)) && typeEl.has(i)) windows.push(i);
    for (const b of rooms.filter(r => r.bedroom)) {
      const id = gid(b.e), f = { bedroom: true, drop: 0 };
      note(id, 'drop', 'assumed', 'A room floor has no drop beside it');
      const al = alarms.filter(a => a.room === b.ri); f.alarm_in_room = al.length > 0;
      note(id, 'alarm_in_room', 'derived', al.length ? `${al[0].name} is in this room` : 'No smoke alarm found in this room');
      const ws = windows.filter(w => inRoom(w, b.ri));
      const w = ws.map(i => ({ i, area: obc(i, 'window_opening_area'), side: obc(i, 'window_opening_min_side'), well: obc(i, 'window_well_clearance') })).sort((a, c) => (c.area || 0) - (a.area || 0))[0];
      if (w) {
        if (w.area !== undefined) { f.window_opening_area = w.area; note(id, 'window_opening_area', 'obc', via('window_opening_area')); }
        if (w.side !== undefined) { f.window_opening_min_side = w.side; note(id, 'window_opening_min_side', 'obc', via('window_opening_min_side')); }
        if (w.well !== undefined) { f.window_well_clearance = w.well; f.window_in_well = true; note(id, 'window_in_well', 'derived', 'The window has a window well clearance'); }
      }
      const st = storeys.find(s => s.li === b.level);
      if (f.window_in_well === undefined && st && st.elev >= -300) { f.window_in_well = false; note(id, 'window_in_well', 'derived', 'A window on a storey at or above ground does not open into a well'); }
      if (!ws.length) warnings.push(`${b.label}: no window found in this room.`);
      add('bedroom', id, b.label, f, [b.e, ...ws, ...al.map(a => a.i)]);
    }

    // stairs, and the railings Revit hosts on them (listed right after the stair in the model)
    const stairIdx = [], rails = [];
    for (let i = 0; i < n; i++) {
      if (/^stairs$/i.test(rcat(i)) && P(i, 'Actual Number of Risers')) stairIdx.push(i);
      else if (/^railings$/i.test(rcat(i)) && typeEl.has(i)) {
        const nm = name(i) + ' ' + typeName(i);
        rails.push({ i, kind: /guard|balcon|balust|garde/i.test(nm) ? 'guard' : /hand|main courante/i.test(nm) ? 'handrail' : 'guard', h: obc(i, 'guard_height') ?? len(i, 'Railing Height') ?? len(i, 'Height'), gap: obc(i, 'guard_gap'), drop: obc(i, 'drop'), hosted: elLevel[i] < 0, used: false });
      }
    }
    // a stair and its flights can both carry riser counts (models converted from IFC): keep the flights
    const baseName = i => name(i).replace(/[\s,]+(flight|run|vol[ée]e)\b.*$/i, '').trim().toLowerCase();
    const isFlight = i => /\b(flight|run|vol[ée]e)\b/i.test(name(i));
    const skipStair = new Set(stairIdx.filter(i => !isFlight(i) && stairIdx.some(j => j !== i && isFlight(j) && baseName(j) === baseName(i))));
    for (let s = 0; s < stairIdx.length; s++) {
      const i = stairIdx[s], next = stairIdx[s + 1] ?? n, id = gid(i), f = { stair: true };
      if (skipStair.has(i)) continue;
      const nt = (k, from, t) => note(id, k, from, t);
      const set = (k, v, from, t) => { if (v !== undefined && v !== null && !Number.isNaN(v)) { f[k] = v; nt(k, from, t); } };
      set('risers', obc(i, 'risers') ?? num(P(i, 'Actual Number of Risers')), 'ifc', 'Revit: Actual Number of Risers');
      set('rise', obc(i, 'rise') ?? len(i, 'Actual Riser Height'), 'ifc', 'Revit: Actual Riser Height');
      set('run', obc(i, 'run') ?? len(i, 'Actual Tread Depth'), 'ifc', 'Revit: Actual Tread Depth (the run)');
      set('stair_width', obc(i, 'stair_width') ?? len(i, 'Actual Run Width') ?? len(i, 'Width'), 'ifc', 'Revit: stair width');
      set('headroom', obc(i, 'headroom'), 'obc', via('headroom'));
      if (f.risers && f.rise) set('flight_height', Math.round(f.risers * f.rise), 'derived', `${f.risers} risers × ${f.rise} mm (whole stair: Revit gives the total, not each flight)`);
      const nos = len(i, 'Nosing Length') ?? len(i, 'NosingLength');
      if (f.run !== undefined) set('tread_depth', obc(i, 'tread_depth') ?? (nos !== undefined ? r1(f.run + nos) : undefined), 'derived', `Run + nosing (${nos} mm, Revit: Nosing Length)`);
      for (const k of ['rise_diff_adjacent', 'rise_diff_flight', 'run_diff_adjacent', 'run_diff_flight']) { const o = obc(i, k); if (o !== undefined) set(k, o, 'obc', 'Parameter ' + k); else if (f.rise !== undefined) set(k, 0, 'derived', 'Revit computes one riser height and one tread depth for the whole stair, so every step is the same'); }
      const tn = name(i) + ' ' + typeName(i) + ' ' + ((P(i, 'Function') || {}).shown || '');
      f.exterior = /exterior|ext[ée]rieur/i.test(tn); nt('exterior', 'ifc', f.exterior ? 'Revit type or function says exterior' : 'Assumed indoors: the type does not say exterior');
      f.within_home = !f.exterior && base.is_house; nt('within_home', 'derived', f.within_home ? 'An indoor stair in a house is inside the home' : 'Outdoors, or not a house');
      f.exit_stair = false; nt('exit_stair', 'assumed', 'Assumed not a required exit stair');
      f.stair_class = base.service_only ? 'service' : (base.is_house || base.serves_one_home) ? 'private' : 'public'; nt('stair_class', 'derived', f.stair_class === 'service' ? 'Service: it serves only service rooms' : f.stair_class === 'private' ? (base.is_house && !base.serves_one_home ? 'Private: inside a house with a secondary suite' : 'Private: it serves one home') : 'Public: it serves more than one home');
      f.tapered_treads = /spiral|winder|curv|tournant|h[ée]lico/i.test(tn); nt('tapered_treads', f.tapered_treads ? 'ifc' : 'assumed', f.tapered_treads ? 'The stair type names a spiral, curve or winder' : 'Assumed straight: the stair type names no spiral, curve or winder');
      // railings Revit hosts on the stair come right after it; otherwise match railings that name the stair
      const bn = baseName(i);
      // an IFC conversion drops the host link (every railing gets a level): there, a railing on the level of the only
      // stair on that level is taken to be that stair's
      const soleOnLevel = fromIfc && stairIdx.filter(j => !skipStair.has(j) && levelOf(j) === levelOf(i)).length === 1;
      const mine = rails.filter(r => !r.used && ((r.hosted && r.i > i && r.i < next) || (bn.length > 3 && name(r.i).toLowerCase().includes(bn)) || (soleOnLevel && !r.hosted && levelOf(r.i) === levelOf(i))));
      mine.forEach(r => { r.used = true; });
      const hr = mine.filter(r => r.kind === 'handrail' && r.h != null).map(r => r.h).sort((a, b) => a - b);
      if (hr.length) set('handrail_height', hr[0] < 865 ? hr[0] : hr[hr.length - 1], 'derived', 'Revit: Railing Height of the handrail hosted on this stair (matched by its place in the model)');
      const gs = mine.filter(r => r.kind === 'guard');
      const gh = gs.filter(r => r.h != null).map(r => r.h);
      set('has_guard', gs.length > 0, 'derived', gs.length ? 'A guard is hosted on this stair' : 'No guard hosted on this stair');
      if (gh.length) set('guard_height', Math.min(...gh), 'derived', 'Revit: Railing Height of the lowest guard hosted on this stair');
      const gg = gs.map(r => r.gap).filter(v => v != null); if (gg.length) set('guard_gap', Math.max(...gg), 'obc', via('guard_gap'));
      const dr = [obc(i, 'drop'), ...gs.map(r => r.drop)].filter(v => v != null);
      if (dr.length) set('drop', Math.max(...dr), 'obc', 'Parameter drop');
      else if (gs.length && f.flight_height) set('drop', f.flight_height, 'derived', 'The stair has a guard, so its open side is taken to drop the full height of the stair');
      const sub = []; for (let k = i + 1; k < next; k++) if (/stair|railing|landing|support|run/i.test(rcat(k))) sub.push(k);
      add('stair', id, name(i) || 'Stair', f, [i, ...sub]);
    }
    for (const r of rails.filter(r => !r.used && r.kind === 'guard')) {
      const id = gid(r.i), f = {};
      f.has_guard = true; note(id, 'has_guard', 'ifc', 'A railing in the model');
      if (r.h != null) { f.guard_height = r.h; note(id, 'guard_height', 'ifc', 'Revit: Railing Height'); }
      if (r.gap != null) { f.guard_gap = r.gap; note(id, 'guard_gap', 'obc', via('guard_gap')); }
      if (r.drop != null) { f.drop = r.drop; note(id, 'drop', 'obc', 'Parameter drop'); }
      f.exterior = /exterior|balcon|deck|porch/i.test(name(r.i) + typeName(r.i)); note(id, 'exterior', 'derived', f.exterior ? 'Named as a balcony, deck or exterior railing' : 'Assumed indoors');
      f.within_home = !f.exterior && base.is_house; note(id, 'within_home', 'derived', 'Indoors in a house');
      add('guard', id, name(r.i) || 'Guard', f, [r.i]);
    }
    const loose = rails.filter(r => !r.used && r.kind === 'handrail').length;
    if (loose) warnings.push(`${loose} handrail${loose > 1 ? 's are' : ' is'} not hosted on a stair, so ${loose > 1 ? 'they were' : 'it was'} not checked.`);

    // Buildings with more than one home: which home each room belongs to (OpenBEP OB_Room_Suite on the room), shared
    // corridors, the doors from each home onto them, and the fire separations between homes (walls flagged with
    // OB_FireCompartmentBoundary). As in assets/ifc.js, widths come only from parameters, never from geometry.
    const txt = (e, nm) => { const p = P(e, nm); return p && p.raw !== '' ? String(p.shown || p.raw).trim() : ''; };
    const unitOf = new Map(rooms.map(r => [r.ri, txt(r.e, 'OB_Room_Suite')]));
    const units = [...new Set([...unitOf.values()].filter(Boolean))];
    const unitStoreys = u => new Set(rooms.filter(r => unitOf.get(r.ri) === u).map(r => r.level)).size;
    const homeStoreys = units.length ? Math.max(...units.map(unitStoreys)) : undefined;
    const sharedRoom = r => !base.is_house && units.length > 0 && !unitOf.get(r.ri);
    if (!base.is_house && !units.length && rooms.length) warnings.push(`The building holds ${base.dwelling_units} homes but no room has OB_Room_Suite, so shared corridors, suite doors and the walls between homes could not be told apart.`);
    if (homeStoreys !== undefined) {
      const h = elements.find(x => x.id === hid);
      h.facts.home_storeys = homeStoreys; note(hid, 'home_storeys', 'derived', `The most floors any home (OB_Room_Suite) has rooms on: ${homeStoreys}`);
    }
    // a length parameter in mm: Revit Length parameters are in feet; a plain number is taken as mm
    const mm = (e, nm) => { const p = P(e, nm); if (!p || p.raw === '') return undefined; const x = num(p); if (x === undefined) { const k = nm + ' = "' + (p.shown || p.raw) + '"'; bad.set(k, (bad.get(k) || 0) + 1); return undefined; } return /length|distance/i.test(p.type) || (!p.type && !fromIfc) ? Math.round(x * FT) : Math.round(x); };
    const STAIRUSE = /stair|escalier/i;
    for (const r of rooms.filter(r => r.hall)) {
      const id = gid(r.e), f = { hallway: true };
      const w = mm(r.e, 'OB_Room_WidthClear');
      if (w !== undefined) { f.hallway_width = w; note(id, 'hallway_width', 'obc', 'OpenBEP OB_Room_WidthClear on the room'); }
      f.public_corridor = sharedRoom(r) || (!base.is_house && /public corridor|corridor commun/i.test(txt(r.e, 'OB_Room_Use')));
      note(id, 'public_corridor', 'derived', f.public_corridor ? (/public corridor/i.test(txt(r.e, 'OB_Room_Use')) ? 'OB_Room_Use is "Public corridor"' : 'A corridor that belongs to no home (no OB_Room_Suite) in a building with several homes') : base.is_house ? 'A hallway in a house' : `A hallway inside ${unitOf.get(r.ri) || 'a home'}`);
      const nok = obc(r.e, 'hallway_narrow_ok');
      f.hallway_narrow_ok = nok === undefined ? false : !!nok; note(id, 'hallway_narrow_ok', nok === undefined ? 'derived' : 'obc', nok === undefined ? 'The model does not mark a second way out at the bedroom end of this hallway, so the full 860 mm applies' : 'Parameter hallway_narrow_ok');
      if (w === undefined) warnings.push(`${r.label}: no OB_Room_WidthClear, so its width could not be checked.`);
      add('hallway', id, r.label, f, [r.e]);
    }
    const roomByRi = new Map(rooms.map(r => [r.ri, r]));
    for (let i = 0; i < n; i++) {
      if (!/^doors$/i.test(rcat(i)) || !typeEl.has(i)) continue;
      const sides = (sideRooms.get(i) || []).map(ri => roomByRi.get(ri)).filter(Boolean);
      const id = gid(i), f = { door: true };
      const shared = sides.find(r => sharedRoom(r) && (r.hall || STAIRUSE.test(txt(r.e, 'OB_Room_Use') + ' ' + r.label)));
      const outside = sides.length === 1;
      f.door_role = outside ? 'outside' : /bath|salle de bain|wc|toilet/i.test(sides.map(r => txt(r.e, 'OB_Room_Use') + ' ' + r.label).join(' ')) ? 'bathroom' : 'room';
      note(id, 'door_role', 'derived', outside ? 'A door with a room on one side only: taken as an outside door' : 'A door between rooms');
      f.exterior = outside; note(id, 'exterior', 'derived', outside ? 'Revit gives a room on one side only' : 'Rooms on both sides');
      f.suite_exit = !base.is_house && !!shared && sides.some(r => unitOf.get(r.ri));
      note(id, 'suite_exit', 'derived', f.suite_exit ? `The door out of ${sides.map(r => unitOf.get(r.ri)).filter(Boolean)[0]} onto the shared ${shared.label}` : base.is_house ? 'Doors in a house are exempt from the exit door sizes' : 'Not a door from a home onto a shared corridor or stair');
      const w = mm(i, 'Width') ?? mm(i, 'Overall Width') ?? mm(i, 'Rough Width'), h = mm(i, 'Height') ?? mm(i, 'Overall Height') ?? mm(i, 'Rough Height'), cw = mm(i, 'OB_Door_WidthClear');
      if (w !== undefined) { f.door_width = w; note(id, 'door_width', 'ifc', fromIfc ? 'IFC: door OverallWidth' : 'Revit: door Width (the leaf)'); }
      if (h !== undefined) { f.door_height = h; note(id, 'door_height', 'ifc', fromIfc ? 'IFC: door OverallHeight' : 'Revit: door Height'); }
      if (cw !== undefined) { f.door_clear_width = cw; note(id, 'door_clear_width', 'obc', 'OpenBEP OB_Door_WidthClear on the door'); }
      f.drop = 0; note(id, 'drop', 'assumed', 'Assumed no drop beside the door');
      add('door', id, (name(i) && name(i) !== typeName(i) ? name(i) + ' (' + typeName(i) + ')' : typeName(i) || 'Door') + (sides.length ? ': ' + sides.map(r => r.label).join(' / ') : ''), f, [i]);
    }
    const RATE = v => { const s = String(v).toLowerCase().replace(',', '.'); const x = parseFloat(s); if (!isFinite(x)) return undefined; if (/min/.test(s)) return Math.round(x); if (/h|hr|heure/.test(s) || x <= 4) return Math.round(x * 60); return Math.round(x); };
    // OB_Wall_SeparatesSuites on a wall (OB_Floor_SeparatesSuites on a floor): what it stands between, "U201 / U202" or "U201 / Public corridor". It makes the wall a
    // separation between homes (or not, when no side is a home), and gives the storeys of the homes it actually bounds.
    let seps = 0, unsaid = 0;
    const unitSet = new Set(units.map(u => u.toUpperCase()));
    for (let i = 0; i < n; i++) {
      if (!/^(walls|floors)$/i.test(rcat(i))) continue;
      const fb = P(i, 'OB_FireCompartmentBoundary'), sepName = /floor/i.test(rcat(i)) ? 'OB_Floor_SeparatesSuites' : 'OB_Wall_SeparatesSuites', between = txt(i, sepName);
      if (!(fb && yes(fb.raw)) && !between) continue;
      if (/^floors$/i.test(rcat(i)) && !between) continue; // a floor counts only when it says which homes it separates
      seps++;
      const id = gid(i), f = { separation: true };
      const sides = between ? between.split(/\s*(?:\/|\||;|,| and | et )\s*/i).map(s => s.trim()).filter(Boolean) : [];
      const homes = [...new Set(sides.filter(s => unitSet.has(s.toUpperCase())))];
      if (between) {
        f.separates = sides.join(' / ');
        f.separation = homes.length > 0 && !(sides.length === 2 && sides[0].toUpperCase() === sides[1].toUpperCase());
        note(id, 'separation', 'obc', f.separation ? `${sepName}: "${between}"` : `${sepName}: "${between}" names no two different spaces with a home among them, so it is not a separation between homes`);
        note(id, 'separates', 'obc', 'OpenBEP ' + sepName + ' on the ' + rcat(i).toLowerCase().replace(/s$/, ''));
        const odd = sides.filter(s => !unitSet.has(s.toUpperCase()) && !/corridor|stair|escalier|couloir|garage|service|mechanical|storage|commercial|exterior|outside/i.test(s));
        if (units.length && odd.length) warnings.push(`${name(i) || typeName(i) || 'A wall'}: ${sepName} names ${odd.map(s => '"' + s + '"').join(', ')}, which is not an OB_Room_Suite of any room.`);
      } else { note(id, 'separation', 'obc', 'OpenBEP OB_FireCompartmentBoundary on the wall'); if (!base.is_house) unsaid++; }
      const rp = P(i, 'OB_FireResistanceRating'), tn = typeName(i);
      let fr = rp && rp.raw !== '' ? RATE(rp.shown || rp.raw) : undefined, how = 'OpenBEP OB_FireResistanceRating: "' + (rp ? rp.shown || rp.raw : '') + '"';
      if (fr === undefined && rp && rp.raw !== '') { const k = 'OB_FireResistanceRating = "' + (rp.shown || rp.raw) + '"'; bad.set(k, (bad.get(k) || 0) + 1); }
      if (fr === undefined) { const m = /(\d+(?:[.,]\d+)?)\s*(h|hr|hour|heure|min)\b/i.exec(tn); if (m) { fr = RATE(m[1] + ' ' + m[2]); how = `Guessed from the wall type name "${tn}"`; } }
      if (fr !== undefined) { f.fire_rating = fr; note(id, 'fire_rating', how.startsWith('Guessed') ? 'derived' : 'obc', how); }
      if (homes.length) { f.home_storeys = Math.max(...homes.map(h => unitStoreys(units.find(u => u.toUpperCase() === h.toUpperCase())))); note(id, 'home_storeys', 'derived', `The most floors ${homes.join(' or ')} has rooms on`); }
      else if (homeStoreys !== undefined) { f.home_storeys = homeStoreys; note(id, 'home_storeys', 'derived', 'The most floors any home in the building has rooms on (the wall does not say which homes it separates: OB_Wall_SeparatesSuites)'); }
      const lv = levels.find(l => l.li === elLevel[i]);
      add('separation', id, `${name(i) && name(i) !== tn ? name(i) + ': ' : ''}${tn || 'Wall'}${lv ? ' (' + lv.name + ')' : ''}`, f, [i]);
    }
    if (!base.is_house && !seps) warnings.push('No wall has OB_FireCompartmentBoundary or OB_Wall_SeparatesSuites, so the fire separations between homes could not be checked.');
    if (unsaid) warnings.push(`${unsaid} fire separation${unsaid > 1 ? 's do' : ' does'} not say what ${unsaid > 1 ? 'they separate' : 'it separates'} (OB_Wall_SeparatesSuites, for example "U201 / Public corridor"), so ${unsaid > 1 ? 'each was' : 'it was'} taken as a separation between homes, with the storeys of the tallest home.`);

    for (const e of elements) for (const k of Object.keys(e.facts)) if (!(prov[e.id] || {})[k] && baseProv[k]) note(e.id, k, baseProv[k].from, baseProv[k].note);
    const projectFacts = Object.fromEntries([['address', 'OB_SiteAddress'], ['municipality', 'OB_Site_Municipality'], ['province', 'OB_Site_ProvinceTerritory'], ['zone', 'OB_Zoning_Zone'], ['code', 'OB_Code_Applicable']].map(([k, nm]) => [k, pp(nm) && String(pp(nm).v)]).filter(x => x[1]));
    if (oldNames.size) warnings.push('The model uses older OpenBEP names, read for now: rename ' + [...oldNames].map(([o, n]) => o + ' to ' + n).join(', ') + '.');
    for (const [k, c] of bad) warnings.push(`${c} element${c > 1 ? 's have' : ' has'} ${k}, which is not a ${/OB_SmokeAlarm_Interconnected|interconnected|hardwired|battery|ceiling/i.test(k) ? 'yes/no' : 'number'}, so it was left out.`);
    return {
      reader: { name: 'openbuildingcode VIM reader', version: VERSION }, schema: 'VIM',
      counts: { entities: n, storeys: storeys.length, spaces: rooms.length, stairs: stairIdx.length, railings: rails.length, alarms: alarms.length, windows: windows.length },
      building: { name: '', guid: '' },
      project: projectFacts,
      elements, provenance: prov, plan: [], parts, warnings, ms: Date.now() - t0
    };
  }
  const api = { VERSION, COLUMNS, read, build, ZONING_PARAMS };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OBCVim = api;
})(typeof self !== 'undefined' ? self : this);

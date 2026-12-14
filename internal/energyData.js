/**
 * Internal documented sample tariff, provider, and emission-factor dataset.
 * Kept unexported from index.js so only EnergyPriceCalculator forms the
 * public GraftCode contract.
 */

const SAMPLE_DATA_NOTE =
  "Documented sample tariff & provider dataset (2026 baseline estimates; replace with live utility feed for production billing).";

const TIME_OF_USE_FACTORS = {
  standard: 1.0,
  peak: 1.45,
  off_peak: 0.65,
  shoulder: 0.9,
};

const REGIONAL_TARIFFS = {
  "US-EAST": {
    region: "US-EAST",
    currency: "USD",
    unit: "kWh",
    baseRatePerKwh: 0.16,
    peakRatePerKwh: 0.232,
    offPeakRatePerKwh: 0.104,
    shoulderRatePerKwh: 0.144,
    fixedMonthlyFee: 12.5,
    gridFeePerKwh: 0.032,
    taxRatePercent: 6.5,
    co2KgPerKwh: 0.38,
    providers: [
      {
        providerName: "Atlantic Grid Standard",
        planName: "Residential Flat Rate",
        planType: "fixed",
        ratePerKwh: 0.16,
        fixedMonthlyFee: 12.5,
        renewablePercent: 28,
        notes: "Predictable flat tariff with standard grid delivery.",
      },
      {
        providerName: "SunWind Northeast",
        planName: "100% Clean Fixed",
        planType: "renewable",
        ratePerKwh: 0.168,
        fixedMonthlyFee: 9.95,
        renewablePercent: 100,
        notes: "Certified wind & solar RECs with lower monthly service charge.",
      },
      {
        providerName: "MetroPulse Energy",
        planName: "Smart TOU Saver",
        planType: "tou",
        ratePerKwh: 0.142,
        fixedMonthlyFee: 11.0,
        renewablePercent: 45,
        notes: "Blended smart-meter rate rewarding off-peak shifting.",
      },
      {
        providerName: "Apex Value Power",
        planName: "Basic Saver 12",
        planType: "fixed",
        ratePerKwh: 0.149,
        fixedMonthlyFee: 14.0,
        renewablePercent: 22,
        notes: "Lower per-kWh rate with slightly higher fixed monthly fee.",
      },
    ],
  },
  "US-WEST": {
    region: "US-WEST",
    currency: "USD",
    unit: "kWh",
    baseRatePerKwh: 0.24,
    peakRatePerKwh: 0.348,
    offPeakRatePerKwh: 0.156,
    shoulderRatePerKwh: 0.216,
    fixedMonthlyFee: 14.0,
    gridFeePerKwh: 0.045,
    taxRatePercent: 7.25,
    co2KgPerKwh: 0.26,
    providers: [
      {
        providerName: "Pacific Coast Utility",
        planName: "Standard Tiered",
        planType: "fixed",
        ratePerKwh: 0.24,
        fixedMonthlyFee: 14.0,
        renewablePercent: 48,
        notes: "Baseline utility tariff with moderate hydro/solar mix.",
      },
      {
        providerName: "Sierra Solar Co-op",
        planName: "Solar + Storage Choice",
        planType: "renewable",
        ratePerKwh: 0.225,
        fixedMonthlyFee: 12.0,
        renewablePercent: 95,
        notes: "Community solar rate competitive for daytime consumption.",
      },
      {
        providerName: "EV NightShift Power",
        planName: "Off-Peak Optimizer",
        planType: "tou",
        ratePerKwh: 0.205,
        fixedMonthlyFee: 15.0,
        renewablePercent: 60,
        notes: "Designed for EV charging and overnight heat-pump loads.",
      },
    ],
  },
  "EU-CENTRAL": {
    region: "EU-CENTRAL",
    currency: "EUR",
    unit: "kWh",
    baseRatePerKwh: 0.31,
    peakRatePerKwh: 0.45,
    offPeakRatePerKwh: 0.202,
    shoulderRatePerKwh: 0.279,
    fixedMonthlyFee: 11.5,
    gridFeePerKwh: 0.055,
    taxRatePercent: 19.0,
    co2KgPerKwh: 0.29,
    providers: [
      {
        providerName: "RheinEnergie Classic",
        planName: "Basis Komfort",
        planType: "fixed",
        ratePerKwh: 0.31,
        fixedMonthlyFee: 11.5,
        renewablePercent: 44,
        notes: "Standard municipal fixed-price electricity contract.",
      },
      {
        providerName: "NordWind Gruen",
        planName: "OekoStrom 100",
        planType: "renewable",
        ratePerKwh: 0.295,
        fixedMonthlyFee: 10.0,
        renewablePercent: 100,
        notes: "100% EU wind & hydro certified tariff.",
      },
      {
        providerName: "EuroFlex Dynamic",
        planName: "Spot-Linked Smart",
        planType: "tou",
        ratePerKwh: 0.272,
        fixedMonthlyFee: 12.9,
        renewablePercent: 68,
        notes: "Tracks day-ahead wholesale dips for flexible loads.",
      },
    ],
  },
  UK: {
    region: "UK",
    currency: "GBP",
    unit: "kWh",
    baseRatePerKwh: 0.25,
    peakRatePerKwh: 0.363,
    offPeakRatePerKwh: 0.163,
    shoulderRatePerKwh: 0.225,
    fixedMonthlyFee: 15.2,
    gridFeePerKwh: 0.04,
    taxRatePercent: 5.0,
    co2KgPerKwh: 0.21,
    providers: [
      {
        providerName: "Thames Standard Supply",
        planName: "Variable Cap",
        planType: "fixed",
        ratePerKwh: 0.25,
        fixedMonthlyFee: 15.2,
        renewablePercent: 52,
        notes: "Standard variable tariff aligned to regional price cap.",
      },
      {
        providerName: "Albion Green Grid",
        planName: "Zero Carbon Fix",
        planType: "renewable",
        ratePerKwh: 0.242,
        fixedMonthlyFee: 13.5,
        renewablePercent: 100,
        notes: "100% UK offshore wind & solar backed tariff.",
      },
      {
        providerName: "OctoShift Agile",
        planName: "Smart Night Saver",
        planType: "tou",
        ratePerKwh: 0.218,
        fixedMonthlyFee: 14.5,
        renewablePercent: 75,
        notes: "Low overnight half-hourly pricing for smart meters.",
      },
    ],
  },
  "IN-WEST": {
    region: "IN-WEST",
    currency: "INR",
    unit: "kWh",
    baseRatePerKwh: 7.8,
    peakRatePerKwh: 11.31,
    offPeakRatePerKwh: 5.07,
    shoulderRatePerKwh: 7.02,
    fixedMonthlyFee: 150.0,
    gridFeePerKwh: 1.15,
    taxRatePercent: 9.0,
    co2KgPerKwh: 0.68,
    providers: [
      {
        providerName: "Sahyadri State Discom",
        planName: "Domestic Standard",
        planType: "fixed",
        ratePerKwh: 7.8,
        fixedMonthlyFee: 150.0,
        renewablePercent: 24,
        notes: "Standard state distribution slab benchmark.",
      },
      {
        providerName: "SuryaGrid Renewables",
        planName: "Green Open Access",
        planType: "renewable",
        ratePerKwh: 7.15,
        fixedMonthlyFee: 180.0,
        renewablePercent: 92,
        notes: "Solar-heavy tariff ideal for daytime commercial/home loads.",
      },
      {
        providerName: "Deccan Smart TOD",
        planName: "Time-of-Day Saver",
        planType: "tou",
        ratePerKwh: 6.85,
        fixedMonthlyFee: 165.0,
        renewablePercent: 38,
        notes: "Rewards shifting heavy appliances to solar noon or night.",
      },
    ],
  },
  GLOBAL: {
    region: "GLOBAL",
    currency: "USD",
    unit: "kWh",
    baseRatePerKwh: 0.18,
    peakRatePerKwh: 0.261,
    offPeakRatePerKwh: 0.117,
    shoulderRatePerKwh: 0.162,
    fixedMonthlyFee: 12.0,
    gridFeePerKwh: 0.035,
    taxRatePercent: 8.0,
    co2KgPerKwh: 0.44,
    providers: [
      {
        providerName: "Global Benchmark Utility",
        planName: "Standard Composite",
        planType: "fixed",
        ratePerKwh: 0.18,
        fixedMonthlyFee: 12.0,
        renewablePercent: 35,
        notes: "Global composite residential energy benchmark.",
      },
      {
        providerName: "TerraClean Energy",
        planName: "Clean Future 100",
        planType: "renewable",
        ratePerKwh: 0.174,
        fixedMonthlyFee: 10.5,
        renewablePercent: 100,
        notes: "100% renewable composite benchmark tariff.",
      },
      {
        providerName: "FlexGrid Dynamic",
        planName: "Smart TOU Composite",
        planType: "tou",
        ratePerKwh: 0.158,
        fixedMonthlyFee: 11.5,
        renewablePercent: 55,
        notes: "Composite time-of-use benchmark plan.",
      },
    ],
  },
};

/**
 * Module-private validation error (stays unexported per GraftCode rules;
 * gateway propagates the message cleanly to callers).
 */
class EnergyValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "EnergyValidationError";
  }
}

function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function normalizeRegion(region) {
  if (typeof region !== "string" || region.trim() === "") {
    throw new EnergyValidationError(
      `Invalid region: expected a non-empty string. Supported regions: ${Object.keys(REGIONAL_TARIFFS).join(", ")}`
    );
  }
  const normalized = region.trim().toUpperCase().replace(/_/g, "-");
  if (!Object.prototype.hasOwnProperty.call(REGIONAL_TARIFFS, normalized)) {
    throw new EnergyValidationError(
      `Unsupported region "${region}". Supported regions: ${Object.keys(REGIONAL_TARIFFS).join(", ")}`
    );
  }
  return normalized;
}

function normalizeTimeOfUse(timeOfUse) {
  if (typeof timeOfUse !== "string" || timeOfUse.trim() === "") {
    throw new EnergyValidationError(
      `Invalid timeOfUse: expected one of ${Object.keys(TIME_OF_USE_FACTORS).join(", ")}`
    );
  }
  const normalized = timeOfUse.trim().toLowerCase().replace(/[-\s]/g, "_");
  if (!Object.prototype.hasOwnProperty.call(TIME_OF_USE_FACTORS, normalized)) {
    throw new EnergyValidationError(
      `Unsupported timeOfUse "${timeOfUse}". Supported values: ${Object.keys(TIME_OF_USE_FACTORS).join(", ")}`
    );
  }
  return normalized;
}

function requirePositiveNumber(value, fieldName, allowZero = false) {
  const num = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof num !== "number" || !Number.isFinite(num)) {
    throw new EnergyValidationError(`Invalid ${fieldName}: expected a finite number.`);
  }
  if (allowZero ? num < 0 : num <= 0) {
    throw new EnergyValidationError(
      `Invalid ${fieldName}: expected a number ${allowZero ? ">= 0" : "> 0"}.`
    );
  }
  return num;
}

function requireRangeNumber(value, fieldName, min, max) {
  const num = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof num !== "number" || !Number.isFinite(num)) {
    throw new EnergyValidationError(`Invalid ${fieldName}: expected a finite number.`);
  }
  if (num < min || num > max) {
    throw new EnergyValidationError(
      `Invalid ${fieldName}: expected a number between ${min} and ${max}.`
    );
  }
  return num;
}

function requireNonEmptyNumberArray(values, fieldName) {
  let parsed = values;
  if (typeof values === "string") {
    const trimmed = values.trim();
    if (trimmed === "") {
      throw new EnergyValidationError(
        `Invalid ${fieldName}: expected a non-empty array or comma-separated list of numbers.`
      );
    }
    if (trimmed.startsWith("[")) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        throw new EnergyValidationError(
          `Invalid ${fieldName}: malformed JSON array of numbers.`
        );
      }
    } else {
      parsed = trimmed.split(",").map((part) => Number(part.trim()));
    }
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new EnergyValidationError(
      `Invalid ${fieldName}: expected a non-empty array of numbers.`
    );
  }
  const normalized = [];
  for (let i = 0; i < parsed.length; i += 1) {
    const item =
      typeof parsed[i] === "string" && parsed[i].trim() !== ""
        ? Number(parsed[i])
        : parsed[i];
    if (typeof item !== "number" || !Number.isFinite(item) || item < 0) {
      throw new EnergyValidationError(
        `Invalid ${fieldName}[${i}]: every reading must be a finite number >= 0.`
      );
    }
    normalized.push(item);
  }
  return normalized;
}

module.exports = {
  SAMPLE_DATA_NOTE,
  TIME_OF_USE_FACTORS,
  REGIONAL_TARIFFS,
  EnergyValidationError,
  roundTo,
  normalizeRegion,
  normalizeTimeOfUse,
  requirePositiveNumber,
  requireRangeNumber,
  requireNonEmptyNumberArray,
};

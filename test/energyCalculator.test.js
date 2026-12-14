const test = require("node:test");
const assert = require("node:assert/strict");
const { EnergyPriceCalculator } = require("../index");

test("getPrice returns a valid numeric spot price index", () => {
  const price = EnergyPriceCalculator.getPrice();
  assert.equal(typeof price, "number");
  assert.ok(Number.isFinite(price));
  assert.ok(price >= 100 && price <= 104);
});

test("listSupportedRegions returns a JSON array string of supported markets", () => {
  const raw = EnergyPriceCalculator.listSupportedRegions();
  assert.equal(typeof raw, "string");
  const regions = JSON.parse(raw);
  assert.ok(Array.isArray(regions));
  assert.ok(regions.includes("US-EAST"));
  assert.ok(regions.includes("EU-CENTRAL"));
  assert.ok(regions.includes("IN-WEST"));
});

test("getRegionalTariff returns documented tariff details and normalizes region casing", () => {
  const tariff = JSON.parse(EnergyPriceCalculator.getRegionalTariff("us_east"));
  assert.equal(tariff.region, "US-EAST");
  assert.equal(tariff.currency, "USD");
  assert.equal(tariff.unit, "kWh");
  assert.ok(tariff.peakRatePerKwh > tariff.baseRatePerKwh);
  assert.ok(tariff.offPeakRatePerKwh < tariff.baseRatePerKwh);
  assert.match(tariff.dataSource, /sample/i);
});

test("getRegionalTariff rejects unknown or invalid regions", () => {
  assert.throws(
    () => EnergyPriceCalculator.getRegionalTariff("MARS"),
    /Unsupported region/
  );
  assert.throws(
    () => EnergyPriceCalculator.getRegionalTariff(""),
    /Invalid region/
  );
});

test("calculateEnergyCost computes energy, grid fee, tax, total, and CO2 correctly", () => {
  const peak = JSON.parse(
    EnergyPriceCalculator.calculateEnergyCost(100, "US-EAST", "peak")
  );
  const offPeak = JSON.parse(
    EnergyPriceCalculator.calculateEnergyCost("100", "US-EAST", "off-peak")
  );

  assert.equal(peak.region, "US-EAST");
  assert.equal(peak.timeOfUse, "peak");
  assert.equal(offPeak.timeOfUse, "off_peak");
  assert.ok(peak.totalCost > offPeak.totalCost);
  assert.equal(
    peak.subtotal,
    Number((peak.energyCharge + peak.gridDeliveryFee).toFixed(2))
  );
  assert.ok(peak.estimatedCo2Kg > 0);

  const zero = JSON.parse(
    EnergyPriceCalculator.calculateEnergyCost(0, "GLOBAL", "standard")
  );
  assert.equal(zero.totalCost, 0);
  assert.equal(zero.effectiveRatePerKwh, 0);
});

test("calculateEnergyCost validates kwh and timeOfUse", () => {
  assert.throws(
    () => EnergyPriceCalculator.calculateEnergyCost(-10, "US-EAST", "standard"),
    /Invalid kwh/
  );
  assert.throws(
    () => EnergyPriceCalculator.calculateEnergyCost(50, "US-EAST", "midnight"),
    /Unsupported timeOfUse/
  );
});

test("analyzeConsumption handles both comma-separated strings and number arrays", () => {
  const fromArray = JSON.parse(
    EnergyPriceCalculator.analyzeConsumption([1.2, 1.1, 1.0, 1.3, 4.8, 1.4, 1.2, 1.1], "UK")
  );
  const fromCsv = JSON.parse(
    EnergyPriceCalculator.analyzeConsumption("1.2, 1.1, 1.0, 1.3, 4.8, 1.4, 1.2, 1.1", "UK")
  );
  const fromJson = JSON.parse(
    EnergyPriceCalculator.analyzeConsumption("[1.2, 1.1, 1.0, 1.3, 4.8, 1.4, 1.2, 1.1]", "UK")
  );

  assert.deepEqual(fromCsv, fromArray);
  assert.deepEqual(fromJson, fromArray);
  assert.equal(fromArray.region, "UK");
  assert.equal(fromArray.currency, "GBP");
  assert.equal(fromArray.readingCount, 8);
  assert.equal(fromArray.peakHourIndex, 4);
  assert.equal(fromArray.peakKwh, 4.8);
  assert.equal(fromArray.minHourIndex, 2);
  assert.deepEqual(fromArray.anomalyHourIndices, [4]);
  assert.ok(fromArray.loadFactor > 0 && fromArray.loadFactor < 1);
  assert.ok(["HIGH", "MODERATE", "LOW"].includes(fromArray.efficiencyRating));
});

test("analyzeConsumption rejects empty or negative arrays", () => {
  assert.throws(
    () => EnergyPriceCalculator.analyzeConsumption([], "UK"),
    /non-empty array/
  );
  assert.throws(
    () => EnergyPriceCalculator.analyzeConsumption("", "UK"),
    /non-empty array/
  );
  assert.throws(
    () => EnergyPriceCalculator.analyzeConsumption("1, -2, 3", "UK"),
    /every reading must be a finite number >= 0/
  );
});

test("compareProviders returns sorted plans, cheapestPlanName, and greenestPlanName", () => {
  const comparison = JSON.parse(
    EnergyPriceCalculator.compareProviders(600, "EU-CENTRAL")
  );
  assert.equal(comparison.region, "EU-CENTRAL");
  assert.equal(comparison.currency, "EUR");
  assert.ok(Array.isArray(comparison.plans));
  assert.ok(comparison.plans.length >= 3);
  for (let i = 1; i < comparison.plans.length; i += 1) {
    assert.ok(
      comparison.plans[i].estimatedMonthlyCost >=
        comparison.plans[i - 1].estimatedMonthlyCost
    );
  }
  assert.ok(comparison.potentialSwitchSavings >= 0);
  assert.ok(comparison.greenestPlanName.length > 0);
});

test("compareProviders validates monthlyKwh", () => {
  assert.throws(
    () => EnergyPriceCalculator.compareProviders(0, "US-WEST"),
    /Invalid monthlyKwh/
  );
});

test("estimateSavings calculates monthly/annual savings and CO2 reduction", () => {
  const savings = JSON.parse(
    EnergyPriceCalculator.estimateSavings(800, 0.25, "US-EAST", 25)
  );
  assert.equal(savings.region, "US-EAST");
  assert.ok(savings.currentMonthlyCost > savings.recommendedPlanMonthlyCost);
  assert.ok(savings.planSwitchMonthlySavings > 0);
  assert.ok(savings.loadShiftMonthlySavings > 0);
  assert.equal(
    savings.totalEstimatedAnnualSavings,
    Number((savings.totalEstimatedMonthlySavings * 12).toFixed(2))
  );
  assert.ok(savings.savingsPercent > 0);
});

test("estimateSavings validates shiftablePeakPercent range and currentRatePerKwh", () => {
  assert.throws(
    () => EnergyPriceCalculator.estimateSavings(500, 0.2, "US-EAST", 120),
    /between 0 and 100/
  );
  assert.throws(
    () => EnergyPriceCalculator.estimateSavings(500, -0.1, "US-EAST", 20),
    /Invalid currentRatePerKwh/
  );
});

const {
  SAMPLE_DATA_NOTE,
  TIME_OF_USE_FACTORS,
  REGIONAL_TARIFFS,
  roundTo,
  normalizeRegion,
  normalizeTimeOfUse,
  requirePositiveNumber,
  requireRangeNumber,
  requireNonEmptyNumberArray,
} = require("./internal/energyData");

/**
 * Stateless GraftCode backend service for energy pricing, cost calculation,
 * consumption analysis, provider comparison, and savings estimation.
 */
class EnergyPriceCalculator {
  /**
   * Returns the baseline wholesale spot energy price index (cents/kWh).
   * Preserved for backward compatibility with the starter contract.
   * @returns {number}
   */
  static getPrice() {
    return Math.floor(Math.random() * 5) + 100;
  }

  /**
   * Lists all supported regional tariff markets as a JSON array string.
   * @returns {string}
   */
  static listSupportedRegions() {
    return JSON.stringify(Object.keys(REGIONAL_TARIFFS));
  }

  /**
   * Retrieves the documented sample tariff rates and grid metadata for a region (US-EAST, US-WEST, EU-CENTRAL, UK, IN-WEST, GLOBAL) as JSON.
   * @param {string} region Region code (e.g. "US-EAST", "US-WEST", "EU-CENTRAL", "UK", "IN-WEST", "GLOBAL")
   * @returns {string}
   */
  static getRegionalTariff(region) {
    const regionKey = normalizeRegion(region);
    const tariff = REGIONAL_TARIFFS[regionKey];
    return JSON.stringify({
      region: tariff.region,
      currency: tariff.currency,
      unit: tariff.unit,
      baseRatePerKwh: tariff.baseRatePerKwh,
      peakRatePerKwh: tariff.peakRatePerKwh,
      offPeakRatePerKwh: tariff.offPeakRatePerKwh,
      shoulderRatePerKwh: tariff.shoulderRatePerKwh,
      fixedMonthlyFee: tariff.fixedMonthlyFee,
      gridFeePerKwh: tariff.gridFeePerKwh,
      taxRatePercent: tariff.taxRatePercent,
      co2KgPerKwh: tariff.co2KgPerKwh,
      dataSource: SAMPLE_DATA_NOTE,
    });
  }

  /**
   * Calculates total energy cost for kwh (>= 0), region (US-EAST, US-WEST, EU-CENTRAL, UK, IN-WEST, GLOBAL), and timeOfUse (standard, peak, off_peak, shoulder) as JSON.
   * @param {number} kwh Energy consumption in kWh (>= 0)
   * @param {string} region Region code (e.g. "US-EAST", "EU-CENTRAL", "UK", "IN-WEST", "GLOBAL")
   * @param {string} timeOfUse Time-of-use period: "standard", "peak", "off_peak", or "shoulder"
   * @returns {string}
   */
  static calculateEnergyCost(kwh, region, timeOfUse) {
    const validKwh = requirePositiveNumber(kwh, "kwh", true);
    const regionKey = normalizeRegion(region);
    const touKey = normalizeTimeOfUse(timeOfUse);
    const tariff = REGIONAL_TARIFFS[regionKey];

    const unitRate = roundTo(
      tariff.baseRatePerKwh * TIME_OF_USE_FACTORS[touKey],
      4
    );
    const energyCharge = roundTo(validKwh * unitRate, 2);
    const gridDeliveryFee = roundTo(validKwh * tariff.gridFeePerKwh, 2);
    const subtotal = roundTo(energyCharge + gridDeliveryFee, 2);
    const taxAmount = roundTo(subtotal * (tariff.taxRatePercent / 100), 2);
    const totalCost = roundTo(subtotal + taxAmount, 2);
    const effectiveRatePerKwh =
      validKwh > 0 ? roundTo(totalCost / validKwh, 4) : 0;
    const estimatedCo2Kg = roundTo(validKwh * tariff.co2KgPerKwh, 3);

    return JSON.stringify({
      region: tariff.region,
      currency: tariff.currency,
      kwh: roundTo(validKwh, 3),
      timeOfUse: touKey,
      unitRatePerKwh: unitRate,
      energyCharge,
      gridDeliveryFee,
      subtotal,
      taxAmount,
      totalCost,
      effectiveRatePerKwh,
      estimatedCo2Kg,
      dataSource: SAMPLE_DATA_NOTE,
    });
  }

  /**
   * Analyzes hourly kWh readings (pass hourlyKwhReadings as a comma-separated string like "1.2, 1.5, 4.8, 1.1") in a region for peaks, load factor, and anomalies, returning JSON.
   * @param {string} hourlyKwhReadings Comma-separated numbers or JSON array string of hourly kWh readings (e.g. "1.2, 1.5, 4.8, 1.1")
   * @param {string} region Region code (e.g. "US-EAST", "UK", "EU-CENTRAL")
   * @returns {string}
   */
  static analyzeConsumption(hourlyKwhReadings, region) {
    const readings = requireNonEmptyNumberArray(
      hourlyKwhReadings,
      "hourlyKwhReadings"
    );
    const regionKey = normalizeRegion(region);
    const tariff = REGIONAL_TARIFFS[regionKey];

    let totalKwh = 0;
    let peakKwh = readings[0];
    let peakHourIndex = 0;
    let minKwh = readings[0];
    let minHourIndex = 0;

    for (let i = 0; i < readings.length; i += 1) {
      const value = readings[i];
      totalKwh += value;
      if (value > peakKwh) {
        peakKwh = value;
        peakHourIndex = i;
      }
      if (value < minKwh) {
        minKwh = value;
        minHourIndex = i;
      }
    }

    const averageKwh = totalKwh / readings.length;
    const loadFactor = peakKwh > 0 ? averageKwh / peakKwh : 1;
    const anomalyThreshold = averageKwh * 1.5;
    const anomalyHourIndices = [];

    for (let i = 0; i < readings.length; i += 1) {
      if (readings[i] > anomalyThreshold && readings[i] > 0) {
        anomalyHourIndices.push(i);
      }
    }

    const costBreakdown = JSON.parse(
      EnergyPriceCalculator.calculateEnergyCost(totalKwh, regionKey, "standard")
    );

    let efficiencyRating = "MODERATE";
    let recommendation =
      "Balance high-draw appliances away from peak windows to improve load factor.";

    if (loadFactor >= 0.7 && anomalyHourIndices.length === 0) {
      efficiencyRating = "HIGH";
      recommendation =
        "Load profile is well balanced with minimal spikes; consider an off-peak smart plan for further savings.";
    } else if (loadFactor < 0.45 || anomalyHourIndices.length >= 2) {
      efficiencyRating = "LOW";
      recommendation = `Detected ${anomalyHourIndices.length} high-spike interval(s) peaking at index ${peakHourIndex} (${roundTo(peakKwh, 2)} kWh). Shift heavy loads to off-peak hours.`;
    }

    return JSON.stringify({
      region: tariff.region,
      currency: tariff.currency,
      readingCount: readings.length,
      totalKwh: roundTo(totalKwh, 3),
      averageKwh: roundTo(averageKwh, 3),
      peakKwh: roundTo(peakKwh, 3),
      peakHourIndex,
      minKwh: roundTo(minKwh, 3),
      minHourIndex,
      loadFactor: roundTo(loadFactor, 3),
      estimatedTotalCost: costBreakdown.totalCost,
      estimatedCo2Kg: costBreakdown.estimatedCo2Kg,
      anomalyHourIndices,
      efficiencyRating,
      recommendation,
      dataSource: SAMPLE_DATA_NOTE,
    });
  }

  /**
   * Compares documented sample energy plans in a region for monthlyKwh (> 0) usage, ranking cheapest and greenest plans as JSON.
   * @param {number} monthlyKwh Monthly energy consumption in kWh (> 0)
   * @param {string} region Region code (e.g. "US-EAST", "EU-CENTRAL", "UK")
   * @returns {string}
   */
  static compareProviders(monthlyKwh, region) {
    const validMonthlyKwh = requirePositiveNumber(monthlyKwh, "monthlyKwh", false);
    const regionKey = normalizeRegion(region);
    const tariff = REGIONAL_TARIFFS[regionKey];

    const plans = tariff.providers
      .map((provider) => {
        const energyCharge = validMonthlyKwh * provider.ratePerKwh;
        const gridCharge = validMonthlyKwh * tariff.gridFeePerKwh;
        const subtotal = energyCharge + gridCharge + provider.fixedMonthlyFee;
        const total = subtotal * (1 + tariff.taxRatePercent / 100);
        const renewableFactor = 1 - (provider.renewablePercent / 100) * 0.75;
        const estimatedCo2Kg = roundTo(
          validMonthlyKwh * tariff.co2KgPerKwh * renewableFactor,
          2
        );

        return {
          providerName: provider.providerName,
          planName: provider.planName,
          planType: provider.planType,
          ratePerKwh: provider.ratePerKwh,
          fixedMonthlyFee: provider.fixedMonthlyFee,
          estimatedMonthlyCost: roundTo(total, 2),
          renewablePercent: provider.renewablePercent,
          estimatedCo2Kg,
          notes: provider.notes,
        };
      })
      .sort((a, b) => a.estimatedMonthlyCost - b.estimatedMonthlyCost);

    const cheapest = plans[0];
    const mostExpensive = plans[plans.length - 1];
    const greenest = plans.reduce(
      (best, candidate) =>
        candidate.renewablePercent > best.renewablePercent ||
        (candidate.renewablePercent === best.renewablePercent &&
          candidate.estimatedMonthlyCost < best.estimatedMonthlyCost)
          ? candidate
          : best,
      plans[0]
    );

    return JSON.stringify({
      region: tariff.region,
      currency: tariff.currency,
      monthlyKwh: roundTo(validMonthlyKwh, 2),
      cheapestPlanName: `${cheapest.providerName} - ${cheapest.planName}`,
      cheapestMonthlyCost: cheapest.estimatedMonthlyCost,
      greenestPlanName: `${greenest.providerName} - ${greenest.planName}`,
      greenestMonthlyCost: greenest.estimatedMonthlyCost,
      potentialSwitchSavings: roundTo(
        mostExpensive.estimatedMonthlyCost - cheapest.estimatedMonthlyCost,
        2
      ),
      plans,
      dataSource: SAMPLE_DATA_NOTE,
    });
  }

  /**
   * Estimates monthly and annual savings for monthlyKwh (> 0), currentRatePerKwh (> 0), region, and shiftablePeakPercent (0-100), returning JSON.
   * @param {number} monthlyKwh Monthly energy consumption in kWh (> 0)
   * @param {number} currentRatePerKwh Current electricity rate per kWh (> 0)
   * @param {string} region Region code (e.g. "US-EAST", "UK", "EU-CENTRAL")
   * @param {number} shiftablePeakPercent Percentage of monthly peak load shiftable to off-peak (0-100)
   * @returns {string}
   */
  static estimateSavings(
    monthlyKwh,
    currentRatePerKwh,
    region,
    shiftablePeakPercent
  ) {
    const validMonthlyKwh = requirePositiveNumber(monthlyKwh, "monthlyKwh", false);
    const validCurrentRate = requirePositiveNumber(
      currentRatePerKwh,
      "currentRatePerKwh",
      false
    );
    const regionKey = normalizeRegion(region);
    const validShiftPercent = requireRangeNumber(
      shiftablePeakPercent,
      "shiftablePeakPercent",
      0,
      100
    );

    const tariff = REGIONAL_TARIFFS[regionKey];
    const comparison = JSON.parse(
      EnergyPriceCalculator.compareProviders(validMonthlyKwh, regionKey)
    );
    const bestPlan = comparison.plans[0];

    const currentSubtotal =
      validMonthlyKwh * validCurrentRate +
      validMonthlyKwh * tariff.gridFeePerKwh +
      tariff.fixedMonthlyFee;
    const currentMonthlyCost = roundTo(
      currentSubtotal * (1 + tariff.taxRatePercent / 100),
      2
    );

    const planSwitchMonthlySavings = roundTo(
      Math.max(0, currentMonthlyCost - bestPlan.estimatedMonthlyCost),
      2
    );

    const shiftedKwh = validMonthlyKwh * (validShiftPercent / 100);
    const rateSpread = Math.max(
      0,
      tariff.peakRatePerKwh - tariff.offPeakRatePerKwh
    );
    const loadShiftMonthlySavings = roundTo(
      shiftedKwh * rateSpread * (1 + tariff.taxRatePercent / 100),
      2
    );

    const totalEstimatedMonthlySavings = roundTo(
      Math.min(
        currentMonthlyCost,
        planSwitchMonthlySavings + loadShiftMonthlySavings
      ),
      2
    );
    const totalEstimatedAnnualSavings = roundTo(
      totalEstimatedMonthlySavings * 12,
      2
    );
    const savingsPercent =
      currentMonthlyCost > 0
        ? roundTo((totalEstimatedMonthlySavings / currentMonthlyCost) * 100, 1)
        : 0;

    const baselineMonthlyCo2 = validMonthlyKwh * tariff.co2KgPerKwh;
    const monthlyCo2Delta = Math.max(0, baselineMonthlyCo2 - bestPlan.estimatedCo2Kg);
    const annualCo2ReductionKg = roundTo(monthlyCo2Delta * 12, 2);

    const recommendedPlanName = `${bestPlan.providerName} - ${bestPlan.planName}`;
    const recommendation =
      totalEstimatedMonthlySavings > 0
        ? `Switching to ${recommendedPlanName} and shifting ${roundTo(validShiftPercent, 1)}% of peak usage can save ~${totalEstimatedMonthlySavings} ${tariff.currency}/month (${totalEstimatedAnnualSavings} ${tariff.currency}/year).`
        : `Your current rate is already competitive; focus on shifting ${roundTo(validShiftPercent, 1)}% of peak usage to off-peak hours.`;

    return JSON.stringify({
      region: tariff.region,
      currency: tariff.currency,
      monthlyKwh: roundTo(validMonthlyKwh, 2),
      currentRatePerKwh: roundTo(validCurrentRate, 4),
      shiftablePeakPercent: roundTo(validShiftPercent, 1),
      currentMonthlyCost,
      recommendedPlanName,
      recommendedPlanMonthlyCost: bestPlan.estimatedMonthlyCost,
      planSwitchMonthlySavings,
      loadShiftMonthlySavings,
      totalEstimatedMonthlySavings,
      totalEstimatedAnnualSavings,
      savingsPercent,
      annualCo2ReductionKg,
      recommendation,
      dataSource: SAMPLE_DATA_NOTE,
    });
  }
}

module.exports = { EnergyPriceCalculator };

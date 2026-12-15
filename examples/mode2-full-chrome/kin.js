// Epicyclic (planetary) gearbox kinematics — pure math, real dimensions in mm, zero Three.js.
// Tooth constraint for an equally spaced 3-planet set:
//   Z_ring = Z_sun + 2 * Z_planet  (42 = 18 + 2 * 12)
//   (Z_sun + Z_ring) % N_planets === 0  (60 % 3 === 0)

export const SPEC = {
  moduleMm: 4.0,
  zSun: 18,
  zPlanet: 12,
  zRing: 42,
  planets: 3,
  faceWidthMm: 26,
  housingR: 112,
};

// Pitch radii (mm)
export const R_SUN = (SPEC.moduleMm * SPEC.zSun) / 2; // 36 mm
export const R_PLANET = (SPEC.moduleMm * SPEC.zPlanet) / 2; // 24 mm
export const R_RING = (SPEC.moduleMm * SPEC.zRing) / 2; // 84 mm
export const R_CARRIER = R_SUN + R_PLANET; // 60 mm

// Fixed-ring reduction ratio: i = (Z_s + Z_r) / Z_s = 60 / 18 = 3.3333...
export const GEAR_RATIO = (SPEC.zSun + SPEC.zRing) / SPEC.zSun;

/**
 * Given input sun shaft angle (radians) and input RPM, return exact Willis poses & readouts.
 */
export function solveGearbox(sunRad, inputRpm = 120) {
  const carrierRad = sunRad / GEAR_RATIO;
  // Relative planet rotation in carrier frame: ω_p_rel = -(Z_s / Z_p) * (ω_s - ω_c)
  const planetSpinRel = -(SPEC.zSun / SPEC.zPlanet) * (sunRad - carrierRad);
  const outputRpm = inputRpm / GEAR_RATIO;
  // Pitch-line tangential velocity (m/s) relative to carrier
  const omegaRel = ((inputRpm - outputRpm) * 2 * Math.PI) / 60;
  const pitchVelocityMs = omegaRel * (R_SUN * 0.001);

  return {
    sunRad,
    carrierRad,
    planetSpinRel,
    inputRpm,
    outputRpm,
    ratio: GEAR_RATIO,
    torqueMult: GEAR_RATIO,
    pitchVelocityMs,
  };
}

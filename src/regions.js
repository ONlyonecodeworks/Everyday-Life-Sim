// The planet's regions: stable geography, and the small simulation each one runs.
//
// The island under src/landscape.js is local detail. What the planet reports —
// its population, stored food and water, and climate — is kept here, where every
// region holds its own residents and supplies and advances once per simulated day.

export const PLANET_REGIONS = [
  {
    id: 'westreach',
    name: 'Westreach',
    latitude: 46,
    longitude: -116,
    climate: { label: 'Coastal', temperature: 12, rainfall: 58, fertility: 64 }
  },
  {
    id: 'suncoast',
    name: 'Suncoast',
    latitude: 24,
    longitude: -82,
    climate: { label: 'Subtropical', temperature: 24, rainfall: 72, fertility: 70 }
  },
  {
    id: 'andean-highlands',
    name: 'Andean Highlands',
    latitude: -14,
    longitude: -68,
    climate: { label: 'Highland', temperature: 9, rainfall: 44, fertility: 42 }
  },
  {
    id: 'green-delta',
    name: 'Green Delta',
    latitude: 7,
    longitude: 5,
    climate: { label: 'Tropical', temperature: 27, rainfall: 84, fertility: 78 }
  },
  {
    id: 'mediterranean',
    name: 'Mediterranean',
    latitude: 39,
    longitude: 20,
    climate: { label: 'Dry coast', temperature: 19, rainfall: 40, fertility: 56 }
  },
  {
    id: 'monsoon-basin',
    name: 'Monsoon Basin',
    latitude: 22,
    longitude: 78,
    climate: { label: 'Monsoon', temperature: 26, rainfall: 88, fertility: 82 }
  },
  {
    id: 'eastern-range',
    name: 'Eastern Range',
    latitude: 35,
    longitude: 119,
    climate: { label: 'Temperate', temperature: 16, rainfall: 52, fertility: 62 }
  },
  {
    id: 'southern-isles',
    name: 'Southern Isles',
    latitude: -24,
    longitude: 137,
    climate: { label: 'Arid', temperature: 22, rainfall: 26, fertility: 34 }
  }
];

const FOOD_PER_RESIDENT = 0.9;
const WATER_PER_RESIDENT = 0.6;
// Supplies are forecast from the daily snapshots each region keeps of itself.
const FORECAST_HISTORY = 10;
const FORECAST_WINDOW = 7;
const FORECAST_MIN_SAMPLES = 3;
const FORECAST_FLAT_SLOPE = 0.25;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Weather systems that travel the planet. Each one has a centre, a radius and a
// drift, and only the regions it is over feel it, for as long as it stays there.
// `temperature` and `rainfall` shift that region's climate for the day; `food`
// and `water` scale what its land yields; `foodLoss` and `waterLoss` take a share
// of what it has stored; `health` is lost by its residents each day.
const WEATHER_EFFECTS = {
  storm: {
    label: 'Storm', temperature: -3, rainfall: 30, food: 0.6, water: 1.5,
    foodLoss: 0.07, waterLoss: 0, health: 1.6
  },
  heatwave: {
    label: 'Heatwave', temperature: 10, rainfall: -20, food: 0.85, water: 0.5,
    foodLoss: 0, waterLoss: 0.09, health: 2.2
  },
  coldsnap: {
    label: 'Cold snap', temperature: -11, rainfall: 0, food: 0.7, water: 0.9,
    foodLoss: 0.06, waterLoss: 0, health: 2
  }
};
const MAX_WEATHER_SYSTEMS = 3;

function angularDistance(latA, lonA, latB, lonB) {
  const toRadians = Math.PI / 180;
  const a = latA * toRadians;
  const b = latB * toRadians;
  const delta = (lonB - lonA) * toRadians;
  const cosine = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(delta);
  return Math.acos(clamp(cosine, -1, 1)) / toRadians;
}

const wrapLongitude = (longitude) => ((longitude + 540) % 360) - 180;

// A repeatable pseudo-random number in [0, 1) from a number.
function hash(value) {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// The belt a latitude sits in, which is what its climate follows.
function zoneFor(latitude) {
  const distance = Math.abs(latitude);
  if (distance < 15) return 'Equatorial';
  if (distance < 35) return 'Subtropical';
  if (distance < 55) return 'Temperate';
  return 'Polar';
}

// Seasons come with the hemisphere: the south is half a year behind the north, and
// the seasonal swing is gentlest at the equator and strongest toward the poles.
function seasonFor(region, context) {
  const { seasons, seasonIndex } = context;
  if (Array.isArray(seasons) && seasons.length && Number.isInteger(seasonIndex)) {
    const shift = region.latitude < 0 ? Math.floor(seasons.length / 2) : 0;
    return seasons[(seasonIndex + shift) % seasons.length];
  }
  return context.season;
}

const seasonStrength = (region) => clamp(0.35 + Math.abs(region.latitude) / 50, 0.35, 1.3);

// A region's climate for today: its own base, shifted by its hemisphere's season,
// the weather passing over the world, and the global climate sliders.
function resolveClimate(region, context = {}) {
  const season = seasonFor(region, context);
  const weather = context.weather ?? 'clear';
  const settings = context.settings ?? {};
  const seasonTemperature = Number.isFinite(season?.temperature)
    ? season.temperature * seasonStrength(region) : 0;
  const weatherTemperature = weather === 'rain' ? -2 : weather === 'dry' ? 4 : 0;
  const globalRainfall = Number.isFinite(settings.rainfall) ? settings.rainfall : 55;
  const globalFertility = Number.isFinite(settings.fertility) ? settings.fertility : 60;
  return {
    temperature: clamp(region.climate.temperature + seasonTemperature + weatherTemperature, -24, 48),
    rainfall: clamp(region.climate.rainfall + (globalRainfall - 55) * 0.5, 0, 100),
    fertility: clamp(region.climate.fertility + (globalFertility - 60) * 0.5, 0, 100)
  };
}

const joinNames = (names) => (names.length > 1
  ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  : names[0]);
const dayCount = (days) => `${days} ${days === 1 ? 'day' : 'days'}`;

// Days a supply lasts, from the trend of its daily snapshots. A supply that is
// holding steady or refilling cannot run out on this trend, so it reads as
// recovering, and fewer than a few days of history shows no trend at all.
function forecastSupply(snapshots, kind, stock) {
  if (snapshots.length < FORECAST_MIN_SAMPLES) return { status: 'unknown', days: null };
  const window = snapshots.slice(-FORECAST_WINDOW);
  const count = window.length;
  const meanDay = window.reduce((total, sample) => total + sample.day, 0) / count;
  const meanValue = window.reduce((total, sample) => total + sample[kind], 0) / count;
  let covariance = 0;
  let variance = 0;
  for (const sample of window) {
    const dayOffset = sample.day - meanDay;
    covariance += dayOffset * (sample[kind] - meanValue);
    variance += dayOffset * dayOffset;
  }
  const slope = variance > 0 ? covariance / variance : 0;
  if (slope > -FORECAST_FLAT_SLOPE) return { status: 'recovering', days: null };
  if (stock <= 1) return { status: 'empty', days: 0 };
  return { status: 'declining', days: Math.max(1, Math.round(stock / -slope)) };
}

export class RegionSimulation {
  constructor() {
    this.regions = PLANET_REGIONS.map((definition) => ({
      id: definition.id,
      name: definition.name,
      latitude: definition.latitude,
      longitude: definition.longitude,
      climate: { ...definition.climate },
      zone: zoneFor(definition.latitude),
      today: { ...definition.climate },
      alerts: [],
      population: 0,
      maxPopulation: 30 + Math.round(definition.climate.fertility * 0.4 + definition.climate.rainfall * 0.12),
      health: 88,
      trend: 0,
      food: { stock: 0, capacity: Math.round(140 + definition.climate.fertility * 2.2) },
      water: { stock: 0, capacity: Math.round(130 + definition.climate.rainfall * 2.2) },
      shortage: { food: false, water: false },
      history: [],
      forecast: { food: { status: 'unknown', days: null }, water: { status: 'unknown', days: null } }
    }));
    this.day = 1;
    this.systems = [];
    this.nextSystemId = 1;
  }

  reset(settings = {}, context = {}) {
    const starting = Number.isFinite(settings.population) ? settings.population : 16;
    const base = 14 + starting * 0.6;
    this.systems = [];
    for (const region of this.regions) {
      region.alerts = [];
      const share = 0.6 + region.climate.fertility / 100 * 0.8;
      region.population = Math.max(4, Math.round(base * share));
      region.health = 88;
      region.trend = 0;
      region.food.stock = Math.round(region.food.capacity * 0.55);
      region.water.stock = Math.round(region.water.capacity * 0.55);
      region.shortage = { food: false, water: false };
      region.today = resolveClimate(region, { ...context, settings });
      region.history = [{ day: 1, food: region.food.stock, water: region.water.stock }];
      region.forecast = {
        food: forecastSupply(region.history, 'food', region.food.stock),
        water: forecastSupply(region.history, 'water', region.water.stock)
      };
    }
    this.day = 1;
  }

  // Weather systems form near a region, drift across the planet with the winds of
  // its latitude, and die out. Everything here is a pure function of the day, so
  // the same world always has the same weather. Returns announcements for the feed.
  updateWeatherSystems(day) {
    const events = [];
    const regionsUnder = (system) => this.regions.filter((region) => angularDistance(
      region.latitude, region.longitude, system.latitude, system.longitude
    ) <= system.radius);

    const surviving = [];
    for (const system of this.systems) {
      system.age += 1;
      const effect = WEATHER_EFFECTS[system.kind];
      if (system.age >= system.duration) {
        const names = regionsUnder(system).map((region) => region.name);
        if (names.length) events.push({ kind: system.kind, message: `${effect.label} over ${joinNames(names)} has passed.` });
        continue;
      }
      system.latitude = clamp(system.latitude + system.driftLatitude, -75, 75);
      system.longitude = wrapLongitude(system.longitude + system.driftLongitude);
      const reached = regionsUnder(system).filter((region) => !system.hit.has(region.id));
      for (const region of reached) system.hit.add(region.id);
      if (reached.length) {
        events.push({
          kind: system.kind,
          message: `${effect.label} reaches ${joinNames(reached.map((region) => region.name))} · ${dayCount(system.duration - system.age)} left.`
        });
      }
      surviving.push(system);
    }
    this.systems = surviving;

    if (this.systems.length < MAX_WEATHER_SYSTEMS && hash(day * 3.1) < 0.6) {
      const region = this.regions[Math.floor(hash(day * 7.7) * this.regions.length)];
      // Latitude decides what is likely: the warm belts breed storms and heat, the
      // cold season of a place breeds cold snaps.
      const warmBelt = region.zone === 'Equatorial' || region.zone === 'Subtropical';
      const weights = {
        storm: warmBelt ? 1.3 : 1,
        heatwave: clamp((region.today.temperature - 20) / 6, 0, 2),
        coldsnap: clamp((12 - region.today.temperature) / 6, 0, 2)
      };
      const total = weights.storm + weights.heatwave + weights.coldsnap;
      let pick = hash(day * 11.3) * total;
      let kind = 'storm';
      for (const key of Object.keys(weights)) {
        if (pick < weights[key]) { kind = key; break; }
        pick -= weights[key];
      }
      const covered = this.systems.some((system) => system.kind === kind && angularDistance(
        region.latitude, region.longitude, system.latitude, system.longitude
      ) <= system.radius);
      if (!covered) {
        const duration = 3 + Math.floor(hash(day * 5.9) * 4);
        const eastward = Math.abs(region.latitude) >= 30;
        const system = {
          id: this.nextSystemId,
          kind,
          latitude: clamp(region.latitude + (hash(day * 2.3) - 0.5) * 16, -75, 75),
          longitude: wrapLongitude(region.longitude + (hash(day * 4.1) - 0.5) * 20),
          radius: 22 + hash(day * 8.9) * 6,
          driftLongitude: (eastward ? 1 : -1) * (4 + hash(day * 6.7) * 4),
          driftLatitude: Math.sign(region.latitude || 1) * 1.5,
          duration,
          age: 0,
          hit: new Set()
        };
        this.nextSystemId += 1;
        const affected = regionsUnder(system);
        for (const hitRegion of affected) system.hit.add(hitRegion.id);
        if (affected.length) {
          this.systems.push(system);
          events.push({
            kind,
            message: `${WEATHER_EFFECTS[kind].label} hits ${joinNames(affected.map((item) => item.name))} for ${dayCount(duration)}.`
          });
        }
      }
    }
    return events;
  }

  // The next few days of weather over one region, worked out with the very rules
  // the simulation runs. The live systems are copied, stepped forward on the copy,
  // and then put back, so looking ahead changes nothing the world later relies on.
  forecastWeather(region, days = 2) {
    const liveSystems = this.systems;
    const liveNextId = this.nextSystemId;
    const copies = liveSystems.map((system) => ({ ...system, hit: new Set(system.hit) }));
    const outlook = [];
    try {
      this.systems = copies;
      for (let step = 1; step <= days; step += 1) {
        // Spawning is keyed to the day number, so a forecast steps the same days
        // the live world will reach.
        this.updateWeatherSystems(this.day + step);
        const { alerts } = this.weatherOver(region);
        for (const alert of alerts) {
          outlook.push({ day: step, kind: alert.kind, label: alert.label });
        }
      }
    } finally {
      this.systems = liveSystems;
      this.nextSystemId = liveNextId;
    }
    return outlook;
  }

  // What the systems over a region are doing to it today, strongest near the
  // centre of each.
  weatherOver(region) {
    const alerts = [];
    const effect = {
      temperature: 0, rainfall: 0, food: 1, water: 1, foodLoss: 0, waterLoss: 0, health: 0
    };
    for (const system of this.systems) {
      const distance = angularDistance(region.latitude, region.longitude, system.latitude, system.longitude);
      if (distance > system.radius) continue;
      const intensity = 1 - 0.5 * distance / system.radius;
      const kind = WEATHER_EFFECTS[system.kind];
      effect.temperature += kind.temperature * intensity;
      effect.rainfall += kind.rainfall * intensity;
      effect.food *= 1 + (kind.food - 1) * intensity;
      effect.water *= 1 + (kind.water - 1) * intensity;
      effect.foodLoss += kind.foodLoss * intensity;
      effect.waterLoss += kind.waterLoss * intensity;
      effect.health += kind.health * intensity;
      alerts.push({
        kind: system.kind,
        label: kind.label,
        daysLeft: Math.max(1, system.duration - system.age)
      });
    }
    return { alerts, effect };
  }

  // One simulated day for every region: its supplies grow by its own climate and
  // are eaten by its own residents, and its population follows the result.
  advanceDay(context = {}) {
    const day = this.day + 1;
    const settings = context.settings ?? {};
    const weather = context.weather ?? 'clear';
    const foodWeather = weather === 'rain' ? 1.12 : weather === 'dry' ? 0.72 : 1;
    const waterWeather = weather === 'rain' ? 1.4 : weather === 'dry' ? 0.45 : 1;
    const summary = { shortOfFood: 0, shortOfWater: 0, growing: 0, shrinking: 0, events: [] };
    summary.events = this.updateWeatherSystems(day);

    for (const region of this.regions) {
      const season = seasonFor(region, context) ?? { food: 1, water: 1, temperature: 0 };
      const seasonFood = Number.isFinite(season.food) ? season.food : 1;
      const seasonWater = Number.isFinite(season.water) ? season.water : 1;
      const { alerts, effect } = this.weatherOver(region);
      region.alerts = alerts;
      const base = resolveClimate(region, { ...context, season, seasons: null, weather, settings });
      const today = {
        temperature: clamp(base.temperature + effect.temperature, -30, 55),
        rainfall: clamp(base.rainfall + effect.rainfall, 0, 100),
        fertility: base.fertility
      };
      region.today = today;
      const temperatureFood = clamp(1 - Math.abs(today.temperature - 21) * 0.022, 0.42, 1.08);
      const evaporation = clamp(1 - Math.max(0, today.temperature - 24) * 0.022, 0.35, 1);
      const foodGain = region.food.capacity * (0.05 + today.fertility / 100 * 0.08)
        * seasonFood * foodWeather * temperatureFood * effect.food;
      const waterGain = region.water.capacity * (0.045 + today.rainfall / 100 * 0.09)
        * seasonWater * waterWeather * evaporation * effect.water;
      region.food.stock = Math.min(region.food.capacity, region.food.stock + foodGain);
      region.water.stock = Math.min(region.water.capacity, region.water.stock + waterGain);
      // Storms flatten crops and heat dries reservoirs: part of what is stored goes.
      region.food.stock = Math.max(0, region.food.stock * (1 - Math.min(0.5, effect.foodLoss)));
      region.water.stock = Math.max(0, region.water.stock * (1 - Math.min(0.5, effect.waterLoss)));

      const foodNeed = region.population * FOOD_PER_RESIDENT;
      const waterNeed = region.population * WATER_PER_RESIDENT;
      const foodUsed = Math.min(region.food.stock, foodNeed);
      const waterUsed = Math.min(region.water.stock, waterNeed);
      region.food.stock -= foodUsed;
      region.water.stock -= waterUsed;
      const foodMiss = (foodNeed - foodUsed) / Math.max(1, foodNeed);
      const waterMiss = (waterNeed - waterUsed) / Math.max(1, waterNeed);
      const stress = foodMiss + waterMiss;
      region.shortage.food = region.population > 0 && foodMiss > 0;
      region.shortage.water = region.population > 0 && waterMiss > 0;

      const foodRatio = region.food.capacity ? region.food.stock / region.food.capacity : 0;
      const waterRatio = region.water.capacity ? region.water.stock / region.water.capacity : 0;
      if (stress > 0.02) region.health = Math.max(0, region.health - (2 + stress * 6));
      else region.health = Math.min(100, region.health + 1.2 + Math.min(2, foodRatio + waterRatio));
      // Bad weather wears residents down on top of whatever the supplies did.
      if (effect.health > 0) region.health = Math.max(0, region.health - effect.health);

      let change = 0;
      if (stress > 0.02 && region.population > 0) change = -1;
      else if (region.population > 0 && region.health > 55 && foodRatio > 0.25 && waterRatio > 0.25
        && region.population < region.maxPopulation) change = 1;
      region.population = Math.max(0, region.population + change);
      region.trend = change;

      // The day's closing supplies become the next day's point on the trend the
      // forecast is read from.
      region.history.push({ day, food: region.food.stock, water: region.water.stock });
      if (region.history.length > FORECAST_HISTORY) region.history.shift();
      region.forecast = {
        food: forecastSupply(region.history, 'food', region.food.stock),
        water: forecastSupply(region.history, 'water', region.water.stock)
      };

      if (change > 0) summary.growing += 1;
      else if (change < 0) summary.shrinking += 1;
      if (region.shortage.food) summary.shortOfFood += 1;
      if (region.shortage.water) summary.shortOfWater += 1;
    }

    this.day = day;
    return summary;
  }

  totals() {
    let population = 0;
    let food = 0;
    let foodCapacity = 0;
    let water = 0;
    let waterCapacity = 0;
    let healthWeight = 0;
    let weight = 0;
    let trend = 0;
    let shortOfFood = 0;
    let shortOfWater = 0;
    for (const region of this.regions) {
      population += region.population;
      food += region.food.stock;
      foodCapacity += region.food.capacity;
      water += region.water.stock;
      waterCapacity += region.water.capacity;
      const regionWeight = Math.max(1, region.population);
      healthWeight += region.health * regionWeight;
      weight += regionWeight;
      trend += region.trend;
      if (region.shortage.food) shortOfFood += 1;
      if (region.shortage.water) shortOfWater += 1;
    }
    return {
      regions: this.regions.length,
      population,
      food,
      foodCapacity,
      water,
      waterCapacity,
      health: Math.round(healthWeight / Math.max(1, weight)),
      trend,
      shortOfFood,
      shortOfWater
    };
  }
}

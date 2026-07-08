const WEATHER_API = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_API = 'https://geocoding-api.open-meteo.com/v1/search';
const REVERSE_GEOCODING_API = 'https://geocoding-api.open-meteo.com/v1/reverse';

const state = {
  units: 'celsius',
  theme: 'dark',
  favorites: [],
  recentSearches: [],
  currentWeather: null,
  lastCity: ''
};

const dom = {
  searchForm: document.getElementById('searchForm'),
  cityInput: document.getElementById('cityInput'),
  locationBtn: document.getElementById('locationBtn'),
  bgSelect: document.getElementById('bgSelect'),
  unitToggle: document.getElementById('unitToggle'),
  themeToggle: document.getElementById('themeToggle'),
  favoriteBtn: document.getElementById('favoriteBtn'),
  cityName: document.getElementById('cityName'),
  currentDateTime: document.getElementById('currentDateTime'),
  temperature: document.getElementById('temperature'),
  tempUnit: document.getElementById('tempUnit'),
  weatherIcon: document.getElementById('weatherIcon'),
  weatherCondition: document.getElementById('weatherCondition'),
  feelsLike: document.getElementById('feelsLike'),
  humidity: document.getElementById('humidity'),
  windSpeed: document.getElementById('windSpeed'),
  pressure: document.getElementById('pressure'),
  visibility: document.getElementById('visibility'),
  uvIndex: document.getElementById('uvIndex'),
  sunTimes: document.getElementById('sunTimes'),
  weatherTip: document.getElementById('weatherTip'),
  forecastContainer: document.getElementById('forecastContainer'),
  recentSearches: document.getElementById('recentSearches'),
  favoriteCities: document.getElementById('favoriteCities'),
  loadingOverlay: document.getElementById('loadingOverlay'),
  errorBanner: document.getElementById('errorBanner'),
  heroBadge: document.getElementById('heroBadge')
};

function init() {
  loadPreferences();
  bindEvents();

  if (state.lastCity) {
    fetchWeatherByCity(state.lastCity);
  } else {
    requestLocationWeather();
  }
}

function bindEvents() {
  dom.searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const city = dom.cityInput.value.trim();
    if (!city) {
      showError('Please enter a city name.');
      return;
    }
    fetchWeatherByCity(city);
  });

  // Ensure Enter key on the input reliably triggers the search (fallback for older browsers)
  dom.cityInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (typeof dom.searchForm.requestSubmit === 'function') {
        dom.searchForm.requestSubmit();
      } else {
        dom.searchForm.dispatchEvent(new Event('submit', { cancelable: true }));
      }
    }
  });

  // Helpful hint for mobile keyboards to present a Search action
  dom.cityInput.setAttribute('enterkeyhint', 'search');

  // Background selector: allow user override or fall back to auto
  if (dom.bgSelect) {
    dom.bgSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      localStorage.setItem('nova-weather-bg', val);
      if (val === 'auto') {
        if (state.currentWeather) {
          document.body.dataset.weather = state.currentWeather.backgroundClass;
        }
      } else {
        document.body.dataset.weather = val;
      }
    });
  }

  dom.locationBtn.addEventListener('click', requestLocationWeather);
  dom.unitToggle.addEventListener('click', toggleUnits);
  dom.themeToggle.addEventListener('click', toggleTheme);
  dom.favoriteBtn.addEventListener('click', toggleFavorite);
}

function loadPreferences() {
  const savedUnits = localStorage.getItem('nova-weather-units');
  const savedTheme = localStorage.getItem('nova-weather-theme');
  const savedLastCity = localStorage.getItem('nova-weather-last-city');
  const savedFavorites = JSON.parse(localStorage.getItem('nova-weather-favorites') || '[]');
  const savedRecent = JSON.parse(localStorage.getItem('nova-weather-recent') || '[]');
  const savedBg = localStorage.getItem('nova-weather-bg') || 'auto';

  state.units = savedUnits || 'celsius';
  state.theme = savedTheme || 'dark';
  state.lastCity = savedLastCity || '';
  state.favorites = Array.isArray(savedFavorites) ? savedFavorites : [];
  state.recentSearches = Array.isArray(savedRecent) ? savedRecent : [];

  // Apply saved background preference (auto or explicit)
  if (dom.bgSelect) {
    dom.bgSelect.value = savedBg;
  }

  applyTheme();
  updateUnitButton();
  renderLists();
}

function applyTheme() {
  document.body.classList.remove('theme-dark', 'theme-light');
  document.body.classList.add(state.theme === 'dark' ? 'theme-dark' : 'theme-light');
  dom.themeToggle.textContent = state.theme === 'dark' ? '🌙' : '☀️';
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('nova-weather-theme', state.theme);
  applyTheme();
}

function toggleUnits() {
  state.units = state.units === 'celsius' ? 'fahrenheit' : 'celsius';
  localStorage.setItem('nova-weather-units', state.units);
  updateUnitButton();

  if (state.currentWeather) {
    renderWeather(state.currentWeather);
  }
}

function updateUnitButton() {
  dom.unitToggle.textContent = state.units === 'celsius' ? '°C' : '°F';
}

async function fetchWeatherByCity(cityName) {
  showLoading();
  dom.cityInput.value = cityName;

  try {
    const cityData = await searchCity(cityName);
    if (!cityData) {
      throw new Error('City not found. Please try another location.');
    }

    const weatherData = await getWeatherData(cityData.latitude, cityData.longitude, cityData.name, cityData.country_code);
    state.currentWeather = weatherData;
    state.lastCity = cityData.name;
    localStorage.setItem('nova-weather-last-city', cityData.name);

    addRecentSearch(cityData.name);
    renderLists();
    renderWeather(weatherData);
    hideLoading();
  } catch (error) {
    hideLoading();
    showError(error.message || 'Unable to fetch weather right now.');
  }
}

async function requestLocationWeather() {
  if (!navigator.geolocation) {
    showError('Geolocation is not supported on this device.');
    return;
  }

  showLoading();

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      try {
        const { latitude, longitude } = position.coords;
        const locationData = await getLocationFromCoordinates(latitude, longitude);
        const cityName = locationData?.name || 'Your location';
        const weatherData = await getWeatherData(latitude, longitude, cityName, locationData?.country_code || '');
        state.currentWeather = weatherData;
        state.lastCity = cityName;
        localStorage.setItem('nova-weather-last-city', cityName);
        addRecentSearch(cityName);
        renderLists();
        renderWeather(weatherData);
        hideLoading();
      } catch (error) {
        hideLoading();
        showError(error.message || 'Location weather could not be loaded.');
      }
    },
    () => {
      hideLoading();
      if (state.lastCity) {
        fetchWeatherByCity(state.lastCity);
      } else {
        fetchWeatherByCity('London');
      }
    }
  );
}

async function searchCity(cityName) {
  const url = `${GEOCODING_API}?name=${encodeURIComponent(cityName)}&count=1&language=en&format=json`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error('Weather service is unavailable.');
  }

  const data = await response.json();
  return data.results?.[0] || null;
}

async function getLocationFromCoordinates(latitude, longitude) {
  const url = `${REVERSE_GEOCODING_API}?latitude=${latitude}&longitude=${longitude}&language=en&format=json`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error('Unable to resolve your location.');
  }

  const data = await response.json();
  return data.results?.[0] || null;
}

async function getWeatherData(latitude, longitude, cityName, countryCode) {
  const url = `${WEATHER_API}?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,pressure_msl,weather_code,is_day,visibility&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_probability_max&timezone=auto&forecast_days=5`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error('Weather service is unavailable.');
  }

  const data = await response.json();
  const current = data.current;
  const meta = getWeatherMeta(current.weather_code, current.is_day === 1);
  const timezone = data.timezone || 'UTC';

  const forecast = data.daily.time.map((date, index) => {
    const dailyMeta = getWeatherMeta(data.daily.weather_code[index], true);
    return {
      date,
      icon: dailyMeta.icon,
      condition: dailyMeta.condition,
      tempMax: `${formatTemperature(data.daily.temperature_2m_max[index])}°`,
      tempMin: `${formatTemperature(data.daily.temperature_2m_min[index])}°`
    };
  });

  return {
    cityName,
    countryCode,
    timezone,
    currentDateTime: formatDateTime(new Date(), timezone),
    temperature: current.temperature_2m,
    feelsLike: current.apparent_temperature,
    humidity: `${current.relative_humidity_2m}%`,
    windSpeed: formatWindSpeed(current.wind_speed_10m),
    pressure: `${Math.round(current.pressure_msl)}`,
    visibility: `${(current.visibility / 1000).toFixed(1)} km`,
    uvIndex: data.daily.uv_index_max[0]?.toFixed(1) || '--',
    icon: meta.icon,
    condition: meta.condition,
    backgroundClass: meta.backgroundClass,
    tip: meta.tip,
    sunrise: formatTime(data.daily.sunrise[0], timezone),
    sunset: formatTime(data.daily.sunset[0], timezone),
    forecast,
    isDay: current.is_day === 1
  };
}

function renderWeather(weatherData) {
  dom.cityName.textContent = weatherData.cityName;
  dom.currentDateTime.textContent = weatherData.currentDateTime;
  dom.temperature.textContent = `${formatTemperature(weatherData.temperature)}°`;
  dom.tempUnit.textContent = state.units === 'celsius' ? 'C' : 'F';
  dom.weatherIcon.textContent = weatherData.icon;
  dom.weatherCondition.textContent = weatherData.condition;
  dom.feelsLike.textContent = `${formatTemperature(weatherData.feelsLike)}°${state.units === 'celsius' ? 'C' : 'F'}`;
  dom.humidity.textContent = weatherData.humidity;
  dom.windSpeed.textContent = weatherData.windSpeed;
  dom.pressure.textContent = weatherData.pressure;
  dom.visibility.textContent = weatherData.visibility;
  dom.uvIndex.textContent = weatherData.uvIndex;
  dom.sunTimes.textContent = `${weatherData.sunrise} / ${weatherData.sunset}`;
  dom.weatherTip.textContent = weatherData.tip;
  dom.heroBadge.textContent = weatherData.isDay ? 'Current conditions' : 'Tonight';
  // Respect user background preference: 'auto' uses weather, otherwise use explicit selection
  const bgPref = dom.bgSelect?.value || 'auto';
  if (bgPref === 'auto') {
    document.body.dataset.weather = weatherData.backgroundClass;
  } else {
    document.body.dataset.weather = bgPref;
  }
  document.title = `${weatherData.cityName} • Nova Weather`;

  const favoriteLabel = state.favorites.includes(weatherData.cityName) ? '♥ Favorited' : '♡ Favorite';
  dom.favoriteBtn.textContent = favoriteLabel;
  renderForecast(weatherData.forecast);
}

function renderForecast(forecast) {
  if (!forecast?.length) {
    dom.forecastContainer.innerHTML = '<p class="subtle">Forecast unavailable.</p>';
    return;
  }

  dom.forecastContainer.innerHTML = forecast
    .map(
      (day) => `
        <div class="forecast-card">
          <p class="forecast-day">${new Date(day.date).toLocaleDateString('en', { weekday: 'short' })}</p>
          <div class="forecast-icon">${day.icon}</div>
          <p class="forecast-condition">${day.condition}</p>
          <p class="forecast-temp">${day.tempMax} / ${day.tempMin}</p>
        </div>
      `
    )
    .join('');
}

function renderLists() {
  dom.recentSearches.innerHTML = state.recentSearches.length
    ? state.recentSearches
        .map(
          (city) => `
            <li>
              <span>${city}</span>
              <button type="button" data-city="${city}">View</button>
            </li>
          `
        )
        .join('')
    : '<li class="subtle">No recent searches yet.</li>';

  dom.favoriteCities.innerHTML = state.favorites.length
    ? state.favorites
        .map(
          (city) => `
            <li>
              <span>${city}</span>
              <button type="button" data-city="${city}">View</button>
            </li>
          `
        )
        .join('')
    : '<li class="subtle">No favorite cities yet.</li>';

  document.querySelectorAll('#recentSearches button, #favoriteCities button').forEach((button) => {
    button.addEventListener('click', () => fetchWeatherByCity(button.dataset.city));
  });
}

function addRecentSearch(cityName) {
  const normalized = cityName.trim();
  state.recentSearches = [normalized, ...state.recentSearches.filter((item) => item !== normalized)].slice(0, 6);
  localStorage.setItem('nova-weather-recent', JSON.stringify(state.recentSearches));
}

function toggleFavorite() {
  if (!state.currentWeather) {
    return;
  }

  const cityName = state.currentWeather.cityName;
  if (state.favorites.includes(cityName)) {
    state.favorites = state.favorites.filter((item) => item !== cityName);
  } else {
    state.favorites = [cityName, ...state.favorites].slice(0, 6);
  }

  localStorage.setItem('nova-weather-favorites', JSON.stringify(state.favorites));
  renderLists();
  renderWeather(state.currentWeather);
}

function showLoading() {
  dom.loadingOverlay.classList.remove('hidden');
  dom.loadingOverlay.setAttribute('aria-hidden', 'false');
}

function hideLoading() {
  dom.loadingOverlay.classList.add('hidden');
  dom.loadingOverlay.setAttribute('aria-hidden', 'true');
}

function showError(message) {
  dom.errorBanner.textContent = message;
  dom.errorBanner.classList.remove('hidden');
  clearTimeout(showError.timeout);
  showError.timeout = setTimeout(() => {
    dom.errorBanner.classList.add('hidden');
  }, 2600);
}

function formatTemperature(value) {
  return state.units === 'celsius' ? `${Math.round(value)}` : `${Math.round((value * 9) / 5 + 32)}`;
}

function formatWindSpeed(value) {
  return state.units === 'celsius' ? `${Math.round(value)} km/h` : `${(value * 0.621371).toFixed(1)} mph`;
}

function formatTime(value, timezone) {
  return new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone
  }).format(new Date(value));
}

function formatDateTime(value, timezone) {
  return new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone
  }).format(value);
}

function getWeatherMeta(code, isDay) {
  const map = {
    0: { condition: 'Clear sky', icon: isDay ? '☀️' : '🌙', backgroundClass: isDay ? 'sunny' : 'night', tip: isDay ? 'Enjoy the sun, but keep sunscreen handy.' : 'The night is calm—perfect for a slow evening.' },
    1: { condition: 'Mainly clear', icon: isDay ? '🌤️' : '🌙', backgroundClass: isDay ? 'sunny' : 'night', tip: isDay ? 'A bright day is ideal for a walk.' : 'A clear night offers beautiful stargazing.' },
    2: { condition: 'Partly cloudy', icon: '⛅', backgroundClass: 'cloudy', tip: 'A light layer is enough today.' },
    3: { condition: 'Cloudy', icon: '☁️', backgroundClass: 'cloudy', tip: 'Cloud cover may soften the temperature.' },
    45: { condition: 'Fog', icon: '🌫️', backgroundClass: 'foggy', tip: 'Drive carefully and maintain extra space.' },
    48: { condition: 'Rime fog', icon: '🌫️', backgroundClass: 'foggy', tip: 'Visibility may be reduced; stay cautious.' },
    51: { condition: 'Light drizzle', icon: '🌦️', backgroundClass: 'rainy', tip: 'Carry a compact umbrella just in case.' },
    53: { condition: 'Drizzle', icon: '🌦️', backgroundClass: 'rainy', tip: 'A light jacket will keep you comfortable.' },
    55: { condition: 'Heavy drizzle', icon: '🌧️', backgroundClass: 'rainy', tip: 'Rain gear will make the day much easier.' },
    61: { condition: 'Light rain', icon: '🌧️', backgroundClass: 'rainy', tip: 'Keep an umbrella close and choose waterproof shoes.' },
    63: { condition: 'Rain', icon: '🌧️', backgroundClass: 'rainy', tip: 'Plan for a cozier indoor break today.' },
    65: { condition: 'Heavy rain', icon: '🌧️', backgroundClass: 'rainy', tip: 'Stay indoors when possible and avoid flooded roads.' },
    71: { condition: 'Light snow', icon: '❄️', backgroundClass: 'snowy', tip: 'Wear boots and allow extra time for travel.' },
    73: { condition: 'Snow', icon: '❄️', backgroundClass: 'snowy', tip: 'Bundle up and keep your steps steady.' },
    75: { condition: 'Heavy snow', icon: '❄️', backgroundClass: 'snowy', tip: 'Travel only if necessary and take care on icy paths.' },
    95: { condition: 'Thunderstorm', icon: '⛈️', backgroundClass: 'stormy', tip: 'Stay indoors and avoid open areas during lightning.' },
    96: { condition: 'Thunderstorm with hail', icon: '⛈️', backgroundClass: 'stormy', tip: 'Postpone outdoor plans until conditions settle.' }
  };

  return map[code] || { condition: 'Calm weather', icon: '🌈', backgroundClass: 'cloudy', tip: 'A gentle day calls for a relaxed plan.' };
}

document.addEventListener('DOMContentLoaded', init);

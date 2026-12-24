/* ============================================================================
   KUWAIT SMART HOME DASHBOARD — CORE ENGINE
   100% ES5 JavaScript for iPad mini 2 (iOS 12.5.8 Safari)
   Features:
   - Live Clock + Kuwait Hijri (Umm al-Qura + algorithmic fallback) & Gregorian
   - Live Open-Meteo Kuwait Weather + Offline Cache
   - Live Aladhan Kuwait Prayer Times + Accurate Offline Astronomical Fallback
   - Compact Morning & Evening Adhkar Popup with Interactive Tap-to-Count
   - Customizable Widgets, Lights Rooms, AC Units, Family Notes & Cameras
   - Live Home Assistant REST Integration + Auto-Discovery + Local Proxy option
   ============================================================================ */

var STORAGE_KEY = 'kuwait_ipad_dashboard_v1';
var WEATHER_CACHE_KEY = 'kuwait_ipad_weather_v1';
var PRAYER_CACHE_KEY = 'kuwait_ipad_prayer_v1';
var ADHKAR_STATE_KEY = 'kuwait_ipad_adhkar_v1';

var config = loadConfig();
var runtime = {
  activeAcIndex: 0,
  activeCamIndex: 0,
  activeScene: 'relax',
  activeSettingsTab: 'general',
  activeHourlyDay: 0,
  dockView: 'all',
  adhkarPeriod: 'morning',
  adhkarCounts: loadAdhkarCounts(),
  prayerTimes: null,
  prayerSource: 'calc',
  weather: loadWeatherCache(),
  haConnected: false,
  haLastError: false,
  haDiscovered: [],
  camTimer: null,
  haPollTimer: null
};

/* ============================================================================
   STORAGE & HELPERS
   ============================================================================ */
function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadConfig() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return deepClone(DEFAULT_CONFIG);
    var parsed = JSON.parse(raw);
    var merged = deepClone(DEFAULT_CONFIG);
    for (var k in parsed) {
      if (parsed.hasOwnProperty(k)) {
        if (k === 'widgets' && parsed.widgets) {
          for (var wk in parsed.widgets) {
            if (parsed.widgets.hasOwnProperty(wk)) merged.widgets[wk] = parsed.widgets[wk];
          }
        } else if (k === 'ha' && parsed.ha) {
          for (var hk in parsed.ha) {
            if (parsed.ha.hasOwnProperty(hk)) merged.ha[hk] = parsed.ha[hk];
          }
        } else if (k === 'location' && parsed.location) {
          for (var lk in parsed.location) {
            if (parsed.location.hasOwnProperty(lk)) merged.location[lk] = parsed.location[lk];
          }
        } else if (k === 'widgetOrder' && parsed.widgetOrder && parsed.widgetOrder.length) {
          merged.widgetOrder = normalizeWidgetOrder(parsed.widgetOrder);
        } else {
          merged[k] = parsed[k];
        }
      }
    }
    merged.widgetOrder = normalizeWidgetOrder(merged.widgetOrder);
    return merged;
  } catch (e) {
    return deepClone(DEFAULT_CONFIG);
  }
}

function normalizeWidgetOrder(arr) {
  var valid = DEFAULT_CONFIG.widgetOrder;
  var out = [];
  if (arr && arr.length) {
    for (var i = 0; i < arr.length; i++) {
      if (valid.indexOf(arr[i]) !== -1 && out.indexOf(arr[i]) === -1) {
        out.push(arr[i]);
      }
    }
  }
  for (var j = 0; j < valid.length; j++) {
    if (out.indexOf(valid[j]) === -1) {
      out.push(valid[j]);
    }
  }
  return out;
}

function saveConfig() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (e) {
    // Ignore storage quota errors in private browsing
  }
}

function loadWeatherCache() {
  try {
    var raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return {
    temp: 20,
    feels: 19,
    humidity: 44,
    wind: 14,
    code: 0,
    hi: 23,
    lo: 13,
    daily: [
      { dayOffset: 1, hi: 23, lo: 13, code: 0 },
      { dayOffset: 2, hi: 22, lo: 12, code: 2 },
      { dayOffset: 3, hi: 21, lo: 12, code: 0 },
      { dayOffset: 4, hi: 23, lo: 14, code: 1 }
    ]
  };
}

function loadAdhkarCounts() {
  try {
    var raw = localStorage.getItem(ADHKAR_STATE_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      var todayStr = getTodayKey();
      if (parsed && parsed.date === todayStr && parsed.counts) {
        return parsed.counts;
      }
    }
  } catch (e) {}
  return {};
}

function saveAdhkarCounts() {
  try {
    localStorage.setItem(ADHKAR_STATE_KEY, JSON.stringify({
      date: getTodayKey(),
      counts: runtime.adhkarCounts
    }));
  } catch (e) {}
}

function getTodayKey() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function T() {
  return I18N[config.lang] || I18N.ar;
}

function itemLabel(item) {
  if (!item) return '';
  return config.lang === 'ar' ? (item.ar || item.en) : (item.en || item.ar);
}

/* ============================================================================
   KUWAIT HIJRI DATE (Intl Umm al-Qura with Pure-JS Kuwaiti Algorithmic Fallback)
   ============================================================================ */
function computeKuwaitiHijri(date) {
  var day = date.getDate();
  var month = date.getMonth();
  var year = date.getFullYear();
  var m = month + 1;
  var y = year;
  if (m < 3) { y -= 1; m += 12; }

  var a = Math.floor(y / 100);
  var b = 2 - a + Math.floor(a / 4);
  if (y < 1583) b = 0;
  if (y === 1582) {
    if (m > 10) b = -10;
    if (m === 10) {
      b = 0;
      if (day > 4) b = -10;
    }
  }

  var jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524;
  var iyear = 10631.0 / 30.0;
  var epochastro = 1948084;
  var shift1 = 8.01 / 60.0;
  var z = jd - epochastro;
  var cyc = Math.floor(z / 10631.0);
  z = z - 10631 * cyc;
  var j = Math.floor((z - shift1) / iyear);
  var iy = 30 * cyc + j;
  z = z - Math.floor(j * iyear + shift1);
  var im = Math.floor((z + 28.5001) / 29.5);
  if (im === 13) im = 12;
  var id = z - Math.floor(29.5001 * im - 29);

  var t = T();
  var monthName = t.monthsHijri[Math.max(0, Math.min(11, im - 1))];
  if (config.lang === 'ar') {
    return id + ' ' + monthName + ' ' + iy + ' هـ';
  }
  return id + ' ' + monthName + ' ' + iy + ' AH';
}

function formatHijriDate(date) {
  try {
    if (window.Intl && Intl.DateTimeFormat) {
      var loc = config.lang === 'ar'
        ? 'ar-SA-u-ca-islamic-umalqura-nu-latn'
        : 'en-US-u-ca-islamic-umalqura';
      var out = new Intl.DateTimeFormat(loc, {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(date);
      // Verify iOS 12 didn't silently fall back to Gregorian (year >= 1900)
      if (out && out.indexOf('20') === -1 && out.indexOf('19') === -1) {
        return out;
      }
    }
  } catch (e) {}
  return computeKuwaitiHijri(date);
}

function formatGregDate(date) {
  var t = T();
  var dayName = t.daysFull[date.getDay()];
  var monthName = t.monthsGreg[date.getMonth()];
  if (config.lang === 'ar') {
    return dayName + '، ' + date.getDate() + ' ' + monthName + ' ' + date.getFullYear();
  }
  return dayName + ', ' + date.getDate() + ' ' + monthName + ' ' + date.getFullYear();
}

/* ============================================================================
   KUWAIT PRAYER TIMES (Aladhan Live API + Astronomical Offline Calculator)
   ============================================================================ */
function getActiveCoords() {
  var loc = config.location || DEFAULT_CONFIG.location;
  var localTz = -(new Date()).getTimezoneOffset() / 60;
  return {
    lat: typeof loc.lat === 'number' ? loc.lat : KUWAIT_COORDS.lat,
    lng: typeof loc.lng === 'number' ? loc.lng : KUWAIT_COORDS.lng,
    tz: isFinite(localTz) ? localTz : KUWAIT_COORDS.tz
  };
}

function getActiveAreaName() {
  var loc = config.location || DEFAULT_CONFIG.location;
  if (config.lang === 'ar') {
    return loc.ar || 'الكويت';
  }
  return loc.en || 'Kuwait';
}

function findNearestKuwaitArea(lat, lng) {
  var best = null;
  var bestDist = 999999;
  for (var i = 0; i < KUWAIT_AREAS.length; i++) {
    var a = KUWAIT_AREAS[i];
    if (a.id === 'auto') continue;
    var dLat = lat - a.lat;
    var dLng = lng - a.lng;
    var d = dLat * dLat + dLng * dLng;
    if (d < bestDist) {
      bestDist = d;
      best = a;
    }
  }
  // Within ~12 km radius in Kuwait
  if (best && bestDist < 0.015) return best;
  return null;
}

function reverseGeocodeArea(lat, lng, cb) {
  var arUrl = 'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat + '&longitude=' + lng + '&localityLanguage=ar';
  var enUrl = 'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat + '&longitude=' + lng + '&localityLanguage=en';
  var nearest = findNearestKuwaitArea(lat, lng);

  httpGetJson(arUrl, function(errAr, dataAr) {
    var arName = '';
    if (!errAr && dataAr) {
      arName = dataAr.locality || dataAr.city || dataAr.principalSubdivision || '';
    }
    if (!arName && nearest) arName = nearest.ar;
    if (!arName) arName = 'الكويت';

    httpGetJson(enUrl, function(errEn, dataEn) {
      var enName = '';
      if (!errEn && dataEn) {
        enName = dataEn.locality || dataEn.city || dataEn.principalSubdivision || '';
      }
      if (!enName && nearest) enName = nearest.en;
      if (!enName) enName = 'Kuwait';
      cb(arName, enName);
    });
  });
}

function applyDetectedCoords(lat, lng, fallbackAr, fallbackEn, userTriggered) {
  reverseGeocodeArea(lat, lng, function(arName, enName) {
    config.location.lat = lat;
    config.location.lng = lng;
    config.location.ar = arName || fallbackAr || 'الكويت';
    config.location.en = enName || fallbackEn || 'Kuwait';
    saveConfig();
    applyStaticLabels();
    renderSettingsContent();
    fetchKuwaitWeather();
    fetchKuwaitPrayerTimes(true);
    if (userTriggered) {
      var hint = document.getElementById('set-location-hint');
      if (hint) hint.textContent = getActiveAreaName() + ' (' + lat.toFixed(3) + '°N, ' + lng.toFixed(3) + '°E)';
    }
  });
}

function detectLocationByIP(userTriggered) {
  httpGetJson('https://ipwho.is/', function(err, data) {
    if (!err && data && data.success && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
      applyDetectedCoords(data.latitude, data.longitude, data.city || 'الكويت', data.city || 'Kuwait', userTriggered);
    } else if (userTriggered) {
      var hint = document.getElementById('set-location-hint');
      if (hint) hint.textContent = T().locDetectHttpHint;
    }
  });
}

function detectLocationAuto(userTriggered) {
  config.location.mode = 'auto';
  config.location.areaId = 'auto';
  saveConfig();

  var hint = document.getElementById('set-location-hint');
  if (userTriggered && hint) {
    hint.textContent = T().locDetecting;
  }

  var isSecure = (window.location.protocol === 'https:' ||
                  window.location.hostname === 'localhost' ||
                  window.location.hostname === '127.0.0.1');

  if (navigator.geolocation && isSecure) {
    navigator.geolocation.getCurrentPosition(
      function(pos) {
        applyDetectedCoords(pos.coords.latitude, pos.coords.longitude, '', '', userTriggered);
      },
      function() {
        detectLocationByIP(userTriggered);
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 300000 }
    );
  } else {
    // On HTTP LAN Safari (iPad), browser GPS is blocked by iOS — use IP geolocation + hint
    detectLocationByIP(userTriggered);
  }
}

function onSelectKuwaitArea(areaId) {
  if (areaId === 'auto') {
    detectLocationAuto(true);
    return;
  }
  for (var i = 0; i < KUWAIT_AREAS.length; i++) {
    if (KUWAIT_AREAS[i].id === areaId) {
      var a = KUWAIT_AREAS[i];
      config.location = {
        mode: 'manual',
        areaId: a.id,
        ar: a.ar,
        en: a.en,
        lat: a.lat,
        lng: a.lng
      };
      saveConfig();
      applyStaticLabels();
      renderSettingsContent();
      fetchKuwaitWeather();
      fetchKuwaitPrayerTimes(true);
      break;
    }
  }
}

function computeKuwaitPrayerTimes(date) {
  var coords = getActiveCoords();
  var lat = coords.lat;
  var lng = coords.lng;
  var tz = coords.tz;
  var d2r = Math.PI / 180;
  var r2d = 180 / Math.PI;

  var y = date.getFullYear();
  var m = date.getMonth() + 1;
  var d = date.getDate();
  if (m <= 2) { y -= 1; m += 12; }
  var A = Math.floor(y / 100);
  var B = 2 - A + Math.floor(A / 4);
  var jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  var D = jd - 2451545.0;

  var g = (357.529 + 0.98560028 * D) % 360;
  var q = (280.459 + 0.98564736 * D) % 360;
  var L = (q + 1.915 * Math.sin(g * d2r) + 0.020 * Math.sin(2 * g * d2r)) % 360;
  var e = 23.439 - 0.00000036 * D;
  var RA = Math.atan2(Math.cos(e * d2r) * Math.sin(L * d2r), Math.cos(L * d2r)) * r2d / 15;
  RA = (RA + 24) % 24;
  var decl = Math.asin(Math.sin(e * d2r) * Math.sin(L * d2r)) * r2d;
  var eqT = (q / 15) - RA;
  if (eqT > 12) eqT -= 24;
  if (eqT < -12) eqT += 24;

  var dhuhr = 12 + tz - (lng / 15) - eqT;

  function hourAngle(angle) {
    var cosH = (-Math.sin(angle * d2r) - Math.sin(lat * d2r) * Math.sin(decl * d2r)) /
               (Math.cos(lat * d2r) * Math.cos(decl * d2r));
    cosH = Math.max(-1, Math.min(1, cosH));
    return Math.acos(cosH) * r2d / 15;
  }

  var sunrise = dhuhr - hourAngle(0.833);
  var maghrib = dhuhr + hourAngle(0.833);
  var fajr = dhuhr - hourAngle(18.0);
  var isha = dhuhr + hourAngle(17.5);

  var asrAlt = Math.atan(1 / (1 + Math.tan(Math.abs(lat - decl) * d2r))) * r2d;
  var cosAsr = (Math.sin(asrAlt * d2r) - Math.sin(lat * d2r) * Math.sin(decl * d2r)) /
               (Math.cos(lat * d2r) * Math.cos(decl * d2r));
  cosAsr = Math.max(-1, Math.min(1, cosAsr));
  var asr = dhuhr + (Math.acos(cosAsr) * r2d / 15);

  function toMin(h) {
    return Math.round(((h + 24) % 24) * 60);
  }

  return [
    { key: 'fajr', mins: toMin(fajr) },
    { key: 'sunrise', mins: toMin(sunrise) },
    { key: 'dhuhr', mins: toMin(dhuhr) },
    { key: 'asr', mins: toMin(asr) },
    { key: 'maghrib', mins: toMin(maghrib) },
    { key: 'isha', mins: toMin(isha) }
  ];
}

function parseTimeToMins(str) {
  if (!str) return 0;
  var clean = str.split(' ')[0];
  var parts = clean.split(':');
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

function fetchKuwaitPrayerTimes(forceRefresh) {
  var today = getTodayKey();
  var coords = getActiveCoords();
  var cacheKeyTag = today + '_' + coords.lat.toFixed(2) + '_' + coords.lng.toFixed(2);
  if (!forceRefresh) {
    try {
      var cached = localStorage.getItem(PRAYER_CACHE_KEY);
      if (cached) {
        var parsed = JSON.parse(cached);
        if (parsed && parsed.key === cacheKeyTag && parsed.times && parsed.times.length === 6) {
          runtime.prayerTimes = parsed.times;
          runtime.prayerSource = 'live';
          renderClockAndPrayers();
          return;
        }
      }
    } catch (e) {}
  }

  // Method 9 = Kuwait (Ministry of Awqaf) using exact area coordinates
  var url = 'https://api.aladhan.com/v1/timings?latitude=' + coords.lat + '&longitude=' + coords.lng + '&method=9';
  httpGetJson(url, function(err, data) {
    if (!err && data && data.data && data.data.timings) {
      var tm = data.data.timings;
      var list = [
        { key: 'fajr', mins: parseTimeToMins(tm.Fajr) },
        { key: 'sunrise', mins: parseTimeToMins(tm.Sunrise) },
        { key: 'dhuhr', mins: parseTimeToMins(tm.Dhuhr) },
        { key: 'asr', mins: parseTimeToMins(tm.Asr) },
        { key: 'maghrib', mins: parseTimeToMins(tm.Maghrib) },
        { key: 'isha', mins: parseTimeToMins(tm.Isha) }
      ];
      runtime.prayerTimes = list;
      runtime.prayerSource = 'live';
      try {
        localStorage.setItem(PRAYER_CACHE_KEY, JSON.stringify({ key: cacheKeyTag, times: list }));
      } catch (e) {}
      renderClockAndPrayers();
    }
  });
}

function formatMins(mins) {
  var h = Math.floor(mins / 60) % 24;
  var m = mins % 60;
  if (config.clock24) {
    return pad2(h) + ':' + pad2(m);
  }
  var t = T();
  var suffix = h >= 12 ? t.pm : t.am;
  var h12 = h % 12;
  if (h12 === 0) h12 = 12;
  return h12 + ':' + pad2(m) + ' ' + suffix;
}

/* ============================================================================
   LIVE KUWAIT WEATHER (Open-Meteo Free API + 5-Day Hourly Forecast)
   ============================================================================ */
function fetchKuwaitWeather() {
  var coords = getActiveCoords();
  var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + coords.lat +
            '&longitude=' + coords.lng +
            '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
            '&hourly=temperature_2m,weather_code,precipitation_probability,relative_humidity_2m' +
            '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
            '&timezone=auto&forecast_days=5';

  httpGetJson(url, function(err, data) {
    if (err || !data || !data.current || !data.daily) return;
    var cur = data.current;
    var day = data.daily;
    var dailyArr = [];
    for (var i = 1; i <= 4; i++) {
      if (day.temperature_2m_max && day.temperature_2m_max[i] !== undefined) {
        dailyArr.push({
          dayOffset: i,
          hi: Math.round(day.temperature_2m_max[i]),
          lo: Math.round(day.temperature_2m_min[i]),
          code: day.weather_code[i]
        });
      }
    }

    var hourlyByDay = [[], [], [], [], []];
    if (data.hourly && data.hourly.time && data.hourly.temperature_2m) {
      var hTimes = data.hourly.time;
      var hTemps = data.hourly.temperature_2m;
      var hCodes = data.hourly.weather_code || [];
      var hRain = data.hourly.precipitation_probability || [];
      var hHum = data.hourly.relative_humidity_2m || [];
      for (var h = 0; h < hTimes.length; h++) {
        var dayIdx = Math.floor(h / 24);
        var hourNum = h % 24;
        if (dayIdx >= 0 && dayIdx < 5) {
          hourlyByDay[dayIdx].push({
            hour: hourNum,
            temp: Math.round(hTemps[h]),
            code: typeof hCodes[h] === 'number' ? hCodes[h] : 0,
            rain: typeof hRain[h] === 'number' ? Math.round(hRain[h]) : 0,
            hum: typeof hHum[h] === 'number' ? Math.round(hHum[h]) : 0
          });
        }
      }
    }

    runtime.weather = {
      temp: Math.round(cur.temperature_2m),
      feels: Math.round(cur.apparent_temperature),
      humidity: Math.round(cur.relative_humidity_2m),
      wind: Math.round(cur.wind_speed_10m),
      code: cur.weather_code,
      hi: Math.round(day.temperature_2m_max[0]),
      lo: Math.round(day.temperature_2m_min[0]),
      daily: dailyArr,
      hourlyByDay: hourlyByDay
    };
    try {
      localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(runtime.weather));
    } catch (e) {}
    renderWeather();
    if (!document.getElementById('hourly-backdrop').classList.contains('hidden')) {
      renderHourlyModal();
    }
  });
}

function weatherSvg(code, isNight) {
  if (code === 0 || code === 1) {
    if (isNight) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4.5"></circle><line x1="12" y1="2" x2="12" y2="4.5"></line><line x1="12" y1="19.5" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="6.7" y2="6.7"></line><line x1="17.3" y1="17.3" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="4.5" y2="12"></line><line x1="19.5" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="6.7" y2="17.3"></line><line x1="17.3" y1="6.7" x2="19.07" y2="4.93"></line></svg>';
  }
  if (code >= 51) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 13v8M8 13v8M12 15v8M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"></path></svg>';
  }
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>';
}

function wmoDescription(code) {
  var map = T().wmoCodes;
  if (map[code]) return map[code];
  if (code <= 3) return map[2];
  if (code >= 51 && code <= 65) return map[61];
  if (code >= 80) return map[80];
  return map[0];
}

/* ============================================================================
   NETWORK HELPER (XHR — 100% Reliable on iOS 12 Safari)
   ============================================================================ */
function httpGetJson(url, cb, headers) {
  var xhr = new XMLHttpRequest();
  xhr.open('GET', url, true);
  if (headers) {
    for (var h in headers) {
      if (headers.hasOwnProperty(h)) xhr.setRequestHeader(h, headers[h]);
    }
  }
  xhr.timeout = 10000;
  xhr.onreadystatechange = function() {
    if (xhr.readyState === 4) {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          cb(null, JSON.parse(xhr.responseText));
        } catch (e) {
          cb(e, null);
        }
      } else {
        cb(new Error('HTTP ' + xhr.status), null);
      }
    }
  };
  xhr.onerror = function() { cb(new Error('Network error'), null); };
  xhr.ontimeout = function() { cb(new Error('Timeout'), null); };
  xhr.send();
}

function httpPostJson(url, payload, cb, headers) {
  var xhr = new XMLHttpRequest();
  xhr.open('POST', url, true);
  xhr.setRequestHeader('Content-Type', 'application/json');
  if (headers) {
    for (var h in headers) {
      if (headers.hasOwnProperty(h)) xhr.setRequestHeader(h, headers[h]);
    }
  }
  xhr.timeout = 10000;
  xhr.onreadystatechange = function() {
    if (xhr.readyState === 4) {
      if (xhr.status >= 200 && xhr.status < 300) {
        var parsed = null;
        try { parsed = JSON.parse(xhr.responseText); } catch (e) {}
        cb(null, parsed);
      } else {
        cb(new Error('HTTP ' + xhr.status), null);
      }
    }
  };
  xhr.onerror = function() { cb(new Error('Network error'), null); };
  xhr.ontimeout = function() { cb(new Error('Timeout'), null); };
  xhr.send(JSON.stringify(payload || {}));
}

/* ============================================================================
   THEME ENGINE (Luxury Dark / Crisp Daytime / Auto Sunrise-Maghrib)
   ============================================================================ */
function getEffectiveTheme(prayers, nowMins) {
  if (config.themeMode === 'dark') return 'dark';
  if (config.themeMode === 'light') return 'light';
  var sunrise = prayers[1].mins;
  var maghrib = prayers[4].mins;
  return (nowMins >= sunrise && nowMins < maghrib) ? 'light' : 'dark';
}

function getSkyPhase(prayers, nowMins) {
  var fajr = prayers[0].mins;
  var sunrise = prayers[1].mins;
  var maghrib = prayers[4].mins;
  var isha = prayers[5].mins;
  if (nowMins >= fajr && nowMins < sunrise + 45) return 'sky-fajr';
  if (nowMins >= sunrise + 45 && nowMins < maghrib - 30) return 'sky-day';
  if (nowMins >= maghrib - 30 && nowMins < isha + 20) return 'sky-maghrib';
  return 'sky-night';
}

function applyTheme(prayers, nowMins) {
  var eff = getEffectiveTheme(prayers, nowMins);
  var styleName = config.style || 'hotel';
  var skyPhase = getSkyPhase(prayers, nowMins);
  document.body.className = 'theme-' + eff + ' style-' + styleName + ' ' + skyPhase;

  var t = T();
  var ind = document.getElementById('theme-indicator');
  if (config.themeMode === 'auto') {
    ind.textContent = eff === 'dark' ? t.themeAutoDark : t.themeAutoLight;
  } else {
    ind.textContent = config.themeMode === 'dark' ? t.themeManualDark : t.themeManualLight;
  }

  document.getElementById('quick-theme-label').textContent =
    config.themeMode === 'auto' ? t.themeQuickAuto :
    (config.themeMode === 'dark' ? t.themeQuickDark : t.themeQuickLight);

  var themeSvg = eff === 'dark'
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="4"></circle><line x1="12" y1="2" x2="12" y2="4"></line><line x1="12" y1="20" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="6.34" y2="6.34"></line><line x1="17.66" y1="17.66" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="4" y2="12"></line><line x1="20" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="6.34" y2="17.66"></line><line x1="17.66" y1="6.34" x2="19.07" y2="4.93"></line></svg>';

  document.getElementById('quick-theme-icon').innerHTML = themeSvg;
  var dockThemeIcon = document.getElementById('dock-theme-icon');
  if (dockThemeIcon) dockThemeIcon.innerHTML = themeSvg;

  return eff;
}

function setDockView(view) {
  if (runtime.dockView === view && view !== 'all') {
    runtime.dockView = 'all';
  } else {
    runtime.dockView = view || 'all';
  }
  updateDockButtons();
  applyWidgetVisibility();
}

function updateDockButtons() {
  var views = ['all', 'lights', 'ac', 'cameras'];
  for (var i = 0; i < views.length; i++) {
    var b = document.getElementById('dock-btn-' + views[i]);
    if (!b) continue;
    if (runtime.dockView === views[i]) b.classList.add('is-active');
    else b.classList.remove('is-active');
  }
}

/* ============================================================================
   WIDGET VISIBILITY, REORDERING & GAP-FREE SMART GRID LAYOUT
   ============================================================================ */
function applyWidgetVisibility() {
  var w = config.widgets;
  var order = normalizeWidgetOrder(config.widgetOrder);
  config.widgetOrder = order;
  var dockMode = (config.style === 'hotel' && runtime.dockView !== 'all') ? runtime.dockView : 'all';

  var grid = document.getElementById('dashboard-grid');
  var visibleKeys = [];

  for (var i = 0; i < order.length; i++) {
    var key = order[i];
    var el = document.getElementById('widget-' + key);
    if (!el) continue;
    // Physically place DOM nodes in exact user-selected order
    if (grid) grid.appendChild(el);

    var isShown = (key === 'clock') ? true : !!w[key];
    if (dockMode === 'lights') {
      isShown = (key === 'lights');
    } else if (dockMode === 'ac') {
      isShown = (key === 'ac');
    } else if (dockMode === 'cameras') {
      isShown = (key === 'cameras' || key === 'notes');
    }

    if (isShown) {
      el.classList.remove('hidden');
      visibleKeys.push(key);
    } else {
      el.classList.add('hidden');
    }
  }

  toggleEl('next-prayer-box', !!w.prayers);
  toggleEl('widget-scenes', !!w.lights && !!w.scenes);
  updateDockButtons();

  // Gap-free smart 12-column row packer
  var isWide = { clock: true, lights: true };
  var idx = 0;
  while (idx < visibleKeys.length) {
    var cur = visibleKeys[idx];
    if (cur === 'prayers') {
      setColSpan('widget-' + cur, 'col-12');
      idx += 1;
      continue;
    }

    var next = (idx + 1 < visibleKeys.length) ? visibleKeys[idx + 1] : null;
    if (next && next !== 'prayers') {
      if (isWide[cur] && !isWide[next]) {
        setColSpan('widget-' + cur, 'col-7');
        setColSpan('widget-' + next, 'col-5');
      } else if (!isWide[cur] && isWide[next]) {
        setColSpan('widget-' + cur, 'col-5');
        setColSpan('widget-' + next, 'col-7');
      } else {
        setColSpan('widget-' + cur, 'col-6');
        setColSpan('widget-' + next, 'col-6');
      }
      idx += 2;
    } else {
      setColSpan('widget-' + cur, 'col-12');
      idx += 1;
    }
  }
}

function toggleEl(id, show) {
  var el = document.getElementById(id);
  if (!el) return;
  if (show) el.classList.remove('hidden');
  else el.classList.add('hidden');
}

function setColSpan(id, cls) {
  var el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('col-5', 'col-6', 'col-7', 'col-12');
  el.classList.add(cls);
}

/* ============================================================================
   RENDERERS
   ============================================================================ */
function renderClockAndPrayers() {
  var now = new Date();
  var h = now.getHours();
  var m = now.getMinutes();
  var s = now.getSeconds();
  var nowMins = h * 60 + m;
  var t = T();

  var prayers = runtime.prayerTimes || computeKuwaitPrayerTimes(now);
  var effTheme = applyTheme(prayers, nowMins);

  // Greeting
  document.getElementById('greeting-text').textContent =
    h < 12 ? t.greetMorning : (h < 17 ? t.greetAfternoon : t.greetEvening);

  // Clock digits
  var dispH = config.clock24 ? pad2(h) : (h % 12 === 0 ? 12 : h % 12);
  document.getElementById('clock-main').textContent = dispH + ':' + pad2(m);
  document.getElementById('clock-seconds').textContent = ':' + pad2(s);
  document.getElementById('clock-period').textContent = config.clock24 ? 'AST' : (h >= 12 ? t.pm : t.am);

  // Camera overlay clock
  var camTime = document.getElementById('cam-overlay-time');
  if (camTime) camTime.textContent = pad2(h) + ':' + pad2(m) + ':' + pad2(s);

  // Dates
  document.getElementById('hijri-date').textContent = formatHijriDate(now);
  document.getElementById('greg-date').textContent = formatGregDate(now);

  // Online/Offline indicator
  var netEl = document.getElementById('net-indicator');
  if (netEl) netEl.textContent = (navigator.onLine === false) ? t.netOffline : t.netOnline;

  // Next Prayer
  var nextIdx = 0;
  var diffMins = 0;
  var found = false;
  for (var i = 0; i < prayers.length; i++) {
    if (prayers[i].mins > nowMins) {
      nextIdx = i;
      diffMins = prayers[i].mins - nowMins;
      found = true;
      break;
    }
  }
  if (!found) {
    nextIdx = 0;
    diffMins = (24 * 60 - nowMins) + prayers[0].mins;
  }

  document.getElementById('next-prayer-name').textContent = t.prayers[prayers[nextIdx].key];
  document.getElementById('next-prayer-countdown').textContent =
    t.inPrefix + pad2(Math.floor(diffMins / 60)) + ':' + pad2(diffMins % 60);

  document.getElementById('prayer-source-note').textContent =
    runtime.prayerSource === 'live' ? t.prayerSourceLive : t.prayerSourceCalc;

  // Prayer progress timeline fill (Fajr -> Isha)
  var tlFill = document.getElementById('prayer-timeline-fill');
  if (tlFill && prayers.length === 6) {
    var pStart = prayers[0].mins;
    var pEnd = prayers[5].mins;
    var pct = 4;
    if (nowMins >= pEnd) pct = 100;
    else if (nowMins > pStart && pEnd > pStart) {
      pct = Math.max(4, Math.min(100, Math.round(((nowMins - pStart) / (pEnd - pStart)) * 100)));
    }
    tlFill.style.width = pct + '%';
  }

  // Prayer grid
  var pHtml = '';
  for (var j = 0; j < prayers.length; j++) {
    var p = prayers[j];
    var isNext = (j === nextIdx);
    var isPassed = found ? (j < nextIdx) : true;
    var tileCls = isNext ? 'prayer-tile card-active-gold' : 'prayer-tile subcard';
    var nameCol = isNext ? 'var(--gold)' : (isPassed ? 'var(--text-muted)' : 'var(--text-soft)');
    var timeCol = isNext ? 'var(--text)' : (isPassed ? 'var(--text-muted)' : 'var(--text)');

    pHtml +=
      '<div class="' + tileCls + '">' +
        '<div class="prayer-name" style="color:' + nameCol + '">' + t.prayers[p.key] + '</div>' +
        '<div class="prayer-time tabular" style="color:' + timeCol + '">' + formatMins(p.mins) + '</div>' +
      '</div>';
  }
  document.getElementById('prayer-grid').innerHTML = pHtml;

  // Sync weather hero icon day/night
  var wIconEl = document.getElementById('weather-hero-icon');
  if (wIconEl && runtime.weather) {
    wIconEl.innerHTML = weatherSvg(runtime.weather.code, effTheme === 'dark');
  }
}

function renderWeather() {
  var w = runtime.weather;
  var t = T();
  if (!w) return;

  document.getElementById('weather-temp').textContent = w.temp + '°';
  document.getElementById('weather-cond').textContent = wmoDescription(w.code);
  document.getElementById('weather-hl').textContent = t.highLowPrefix + w.hi + '°' + t.lowPrefix + w.lo + '°';
  document.getElementById('w-hum-val').textContent = w.humidity + '%';
  document.getElementById('w-wind-val').textContent = w.wind + ' ' + t.windUnit;
  document.getElementById('w-feels-val').textContent = w.feels + '°';

  var isNight = document.body.className.indexOf('theme-dark') !== -1;
  document.getElementById('weather-hero-icon').innerHTML = weatherSvg(w.code, isNight);

  var nowDay = (new Date()).getDay();
  var fcHtml = '';
  for (var i = 0; i < w.daily.length; i++) {
    var d = w.daily[i];
    var dayName = t.daysShort[(nowDay + d.dayOffset) % 7];
    fcHtml +=
      '<button type="button" class="fc-btn" onclick="openHourlyForecast(' + d.dayOffset + ')">' +
        '<div class="fc-day">' + dayName + '</div>' +
        '<div class="fc-icon gold-text">' + weatherSvg(d.code, false) + '</div>' +
        '<div class="fc-temps tabular">' + d.hi + '° <span class="fc-lo">' + d.lo + '°</span></div>' +
      '</button>';
  }
  document.getElementById('forecast-row').innerHTML = fcHtml;
}

function formatHourLabel(hourNum) {
  if (config.clock24) return pad2(hourNum) + ':00';
  var t = T();
  var suffix = hourNum >= 12 ? t.pm : t.am;
  var h12 = hourNum % 12;
  if (h12 === 0) h12 = 12;
  return h12 + ' ' + suffix;
}

function buildFallbackHours(hi, lo, code) {
  var list = [];
  for (var h = 0; h < 24; h++) {
    // Smooth natural diurnal curve: coolest at 05:00, warmest at 15:00
    var phase = Math.cos(((h - 15) / 24) * 2 * Math.PI);
    var temp = Math.round(((hi + lo) / 2) + ((hi - lo) / 2) * phase);
    list.push({ hour: h, temp: temp, code: code || 0, rain: 0, hum: 45 });
  }
  return list;
}

function openHourlyForecast(dayOffset) {
  runtime.activeHourlyDay = Math.max(0, Math.min(4, dayOffset || 0));
  renderHourlyModal();
  document.getElementById('hourly-backdrop').classList.remove('hidden');

  // Auto-scroll to current hour when opening Today
  if (runtime.activeHourlyDay === 0) {
    var nowRow = document.getElementById('hour-row-now');
    if (nowRow && nowRow.scrollIntoView) {
      try { nowRow.scrollIntoView({ block: 'center' }); } catch (e) {}
    }
  }
}

function closeHourlyForecast() {
  document.getElementById('hourly-backdrop').classList.add('hidden');
}

function closeHourlyOnBackdrop(ev) {
  if (ev.target && ev.target.id === 'hourly-backdrop') closeHourlyForecast();
}

function selectHourlyDay(dayIdx) {
  runtime.activeHourlyDay = dayIdx;
  renderHourlyModal();
}

function renderHourlyModal() {
  var t = T();
  var w = runtime.weather;
  var now = new Date();
  var nowDay = now.getDay();
  var nowHour = now.getHours();
  var idx = runtime.activeHourlyDay;

  document.getElementById('hourly-modal-title').textContent = t.hourlyTitle;

  var dayHi = idx === 0 ? w.hi : (w.daily[idx - 1] ? w.daily[idx - 1].hi : w.hi);
  var dayLo = idx === 0 ? w.lo : (w.daily[idx - 1] ? w.daily[idx - 1].lo : w.lo);
  var dayCode = idx === 0 ? w.code : (w.daily[idx - 1] ? w.daily[idx - 1].code : w.code);
  document.getElementById('hourly-modal-sub').textContent =
    getActiveAreaName() + ' • ' + t.highLowPrefix + dayHi + '°' + t.lowPrefix + dayLo + '°';

  // 5 Day Tabs (Today + 4 forecast days)
  var tabsHtml = '';
  for (var d = 0; d < 5; d++) {
    var lbl = d === 0 ? t.todayLabel : t.daysShort[(nowDay + d) % 7];
    var cls = d === idx ? 'hourly-day-tab is-active' : 'hourly-day-tab';
    tabsHtml += '<button type="button" class="' + cls + '" onclick="selectHourlyDay(' + d + ')">' + escHtml(lbl) + '</button>';
  }
  document.getElementById('hourly-day-tabs').innerHTML = tabsHtml;

  var hours = (w.hourlyByDay && w.hourlyByDay[idx] && w.hourlyByDay[idx].length === 24)
    ? w.hourlyByDay[idx]
    : buildFallbackHours(dayHi, dayLo, dayCode);

  var listHtml = '';
  for (var h = 0; h < hours.length; h++) {
    var hr = hours[h];
    var isNow = (idx === 0 && hr.hour === nowHour);
    var isNight = (hr.hour < 6 || hr.hour >= 18);
    var rowCls = isNow ? 'hour-row is-now' : 'hour-row';
    var metaTxt = (hr.rain > 0) ? (t.hourlyRainLbl + ' ' + hr.rain + '%') : (hr.hum + '%');

    listHtml +=
      '<div ' + (isNow ? 'id="hour-row-now" ' : '') + 'class="' + rowCls + '">' +
        '<div class="hour-time-col tabular">' +
          formatHourLabel(hr.hour) +
          (isNow ? ' <span class="hour-now-badge">' + escHtml(t.hourlyNowTag) + '</span>' : '') +
        '</div>' +
        '<div class="hour-mid">' +
          '<div class="hour-icon">' + weatherSvg(hr.code, isNight) + '</div>' +
          '<div class="hour-desc">' + escHtml(wmoDescription(hr.code)) + '</div>' +
        '</div>' +
        '<div class="hour-meta tabular">' + escHtml(metaTxt) + '</div>' +
        '<div class="hour-temp tabular">' + hr.temp + '°</div>' +
      '</div>';
  }
  document.getElementById('hourly-list').innerHTML = listHtml;
}

function renderLights() {
  var t = T();
  var activeCount = 0;
  var html = '';

  for (var i = 0; i < config.lights.length; i++) {
    var l = config.lights[i];
    if (l.on) activeCount++;
    var cls = l.on ? 'light-card card-active-gold' : 'light-card subcard';
    var name = escHtml(itemLabel(l));
    var statusTxt = l.on ? (t.lightOn + ' • ' + l.brightness + '%') : t.lightOff;

    html +=
      '<div class="' + cls + '">' +
        '<div class="light-top" onclick="toggleLight(' + i + ')">' +
          '<div class="light-info">' +
            '<div class="light-icon-box' + (l.on ? ' is-on' : '') + '">' +
              '<svg viewBox="0 0 24 24" fill="' + (l.on ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M9 18h6m-5 3h4M12 2a7 7 0 0 0-4 12.74V16a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-1.26A7 7 0 0 0 12 2z"></path>' +
              '</svg>' +
            '</div>' +
            '<div style="min-width:0;">' +
              '<div class="light-name">' + name + '</div>' +
              '<div class="light-status tabular' + (l.on ? ' is-on' : '') + '">' + statusTxt + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="switch-track' + (l.on ? ' is-on' : '') + '"><div class="switch-knob"></div></div>' +
        '</div>' +
        '<input type="range" min="10" max="100" value="' + l.brightness + '" class="lux-slider" ' +
          (l.on ? '' : 'style="opacity:0.35;"') +
          ' onchange="setLightBrightness(' + i + ', this.value)" />' +
      '</div>';
  }

  if (config.lights.length === 0) {
    html = '<div class="empty-state" style="grid-column:span 2;">' + escHtml(t.mgrLightsTitle) + ' (0)</div>';
  }

  document.getElementById('lights-grid').innerHTML = html;
  document.getElementById('lights-active-count').textContent = activeCount + ' ' + t.lightsOnWord;
  document.getElementById('lights-all-btn').textContent = activeCount > 0 ? t.lightsAllOff : t.lightsAllOn;
}

function renderScenes() {
  var t = T();
  var html = '';
  for (var i = 0; i < t.scenes.length; i++) {
    var sc = t.scenes[i];
    var cls = runtime.activeScene === sc.id ? 'scene-btn is-active' : 'scene-btn';
    html += '<button type="button" class="' + cls + '" onclick="applyScene(\'' + sc.id + '\')">' + sc.label + '</button>';
  }
  document.getElementById('scenes-row').innerHTML = html;
}

function renderAC() {
  var t = T();
  if (config.acs.length === 0) {
    document.getElementById('ac-tabs').innerHTML = '';
    document.getElementById('ac-room-name').textContent = '--';
    document.getElementById('ac-room-status').textContent = t.acOffText;
    document.getElementById('ac-target-temp').textContent = '--°';
    document.getElementById('ac-modes-row').innerHTML = '';
    return;
  }

  if (runtime.activeAcIndex >= config.acs.length) runtime.activeAcIndex = 0;
  var ac = config.acs[runtime.activeAcIndex];

  var tabsHtml = '';
  for (var i = 0; i < config.acs.length; i++) {
    var cls = i === runtime.activeAcIndex ? 'seg-tab is-active' : 'seg-tab';
    tabsHtml += '<button type="button" class="' + cls + '" onclick="selectAc(' + i + ')">' + escHtml(itemLabel(config.acs[i])) + '</button>';
  }
  document.getElementById('ac-tabs').innerHTML = tabsHtml;

  document.getElementById('ac-room-name').textContent = itemLabel(ac);
  var panel = document.getElementById('ac-panel');
  var statusEl = document.getElementById('ac-room-status');
  var pwrBtn = document.getElementById('ac-power-btn');

  if (ac.on) {
    var modeTxt = ac.mode === 'cool' ? t.modeCool : (ac.mode === 'fan' ? t.modeFan : t.modeAuto);
    statusEl.textContent = modeTxt + ' • ' + t.acRoomTemp + ' ' + ac.roomTemp + '°';
    statusEl.style.color = 'var(--cool)';
    panel.className = 'ac-panel card-active-cool';
    pwrBtn.className = 'ac-power-btn is-on';
  } else {
    statusEl.textContent = t.acOffText + ' • ' + t.acRoomTemp + ' ' + ac.roomTemp + '°';
    statusEl.style.color = 'var(--text-muted)';
    panel.className = 'ac-panel subcard';
    pwrBtn.className = 'ac-power-btn';
  }

  var tempEl = document.getElementById('ac-target-temp');
  tempEl.textContent = ac.temp + '°';
  tempEl.style.opacity = ac.on ? '1' : '0.45';

  // Update SVG Rotary AC Thermostat Arc
  var arcEl = document.getElementById('ac-dial-arc');
  if (arcEl) {
    var circ = 326.73; // 2 * PI * 52
    var ratio = (30 - ac.temp) / 14;
    ratio = Math.max(0.14, Math.min(0.95, ratio));
    arcEl.setAttribute('stroke-dasharray', String(circ));
    arcEl.setAttribute('stroke-dashoffset', String((circ * (1 - ratio)).toFixed(1)));
    arcEl.style.opacity = ac.on ? '1' : '0.18';
  }

  var modes = [
    { id: 'cool', label: t.modeCool },
    { id: 'fan', label: t.modeFan },
    { id: 'auto', label: t.modeAuto }
  ];
  var mHtml = '';
  for (var m = 0; m < modes.length; m++) {
    var activeMode = ac.on && ac.mode === modes[m].id;
    mHtml += '<button type="button" class="mode-btn' + (activeMode ? ' is-active' : '') + '" onclick="setAcMode(\'' + modes[m].id + '\')">' + modes[m].label + '</button>';
  }
  document.getElementById('ac-modes-row').innerHTML = mHtml;
}

function renderNotes() {
  var t = T();
  var list = config.notes || [];
  document.getElementById('notes-count-pill').textContent = list.length;

  if (list.length === 0) {
    document.getElementById('notes-list').innerHTML = '<div class="empty-state">' + escHtml(t.noteEmpty) + '</div>';
    return;
  }

  var html = '';
  for (var i = 0; i < list.length; i++) {
    var n = list[i];
    var tagCls = n.tag === 'important' ? 'tag-important' : (n.tag === 'shopping' ? 'tag-shopping' : 'tag-general');
    var tagLabel = n.tag === 'important' ? t.tagImportant : (n.tag === 'shopping' ? t.tagShopping : t.tagGeneral);
    html +=
      '<div class="note-item">' +
        '<div class="note-main" onclick="toggleNoteDone(' + i + ')">' +
          '<div class="note-check' + (n.done ? ' is-done' : '') + '">' + (n.done ? '✓' : '') + '</div>' +
          '<div>' +
            '<div class="note-text' + (n.done ? ' is-done' : '') + '">' + escHtml(n.text) + '</div>' +
            '<div class="note-meta">' +
              '<span class="note-tag ' + tagCls + '">' + escHtml(tagLabel) + '</span>' +
              (n.author ? '<span>' + escHtml(n.author) + '</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="note-del-btn" onclick="deleteFamilyNote(' + i + ')" aria-label="Delete">×</button>' +
      '</div>';
  }
  document.getElementById('notes-list').innerHTML = html;
}

function buildCameraStreamUrl(cam) {
  if (!cam || !cam.url) return '';
  var ts = '_t=' + (new Date()).getTime();
  if (cam.type === 'ha' && config.ha.url && config.ha.token) {
    var cleanHa = config.ha.url.replace(/\/+$/, '');
    var ent = cam.url.indexOf('camera.') === 0 ? cam.url : ('camera.' + cam.url);
    if (config.ha.useProxy) {
      return '/ha-proxy/api/camera_proxy/' + encodeURIComponent(ent) +
        '?ha_target=' + encodeURIComponent(cleanHa) +
        '&ha_token=' + encodeURIComponent(config.ha.token) + '&' + ts;
    }
    return cleanHa + '/api/camera_proxy/' + encodeURIComponent(ent) +
      '?token=' + encodeURIComponent(config.ha.token) + '&' + ts;
  }
  if (cam.type === 'mjpeg') {
    return cam.url;
  }
  return cam.url + (cam.url.indexOf('?') === -1 ? '?' : '&') + ts;
}

function renderCameras() {
  var t = T();
  var cams = config.cameras || [];
  var tabsHtml = '';
  for (var i = 0; i < cams.length; i++) {
    var cls = i === runtime.activeCamIndex ? 'seg-tab is-active' : 'seg-tab';
    tabsHtml += '<button type="button" class="' + cls + '" onclick="selectCamera(' + i + ')">' + escHtml(itemLabel(cams[i])) + '</button>';
  }
  document.getElementById('camera-tabs').innerHTML = tabsHtml;

  var imgEl = document.getElementById('camera-img');
  var phEl = document.getElementById('camera-placeholder');

  if (cams.length === 0) {
    imgEl.classList.add('hidden');
    phEl.classList.remove('hidden');
    document.getElementById('cam-overlay-name').textContent = '--';
    document.getElementById('cam-placeholder-title').textContent = t.camNoCameras;
    return;
  }

  if (runtime.activeCamIndex >= cams.length) runtime.activeCamIndex = 0;
  var active = cams[runtime.activeCamIndex];
  document.getElementById('cam-overlay-name').textContent = itemLabel(active);
  document.getElementById('cam-placeholder-title').textContent = t.camPlaceholderTitle;
  document.getElementById('cam-placeholder-sub').textContent = t.camPlaceholderSub;

  var streamUrl = buildCameraStreamUrl(active);
  if (streamUrl) {
    imgEl.onerror = function() {
      imgEl.classList.add('hidden');
      phEl.classList.remove('hidden');
    };
    imgEl.onload = function() {
      phEl.classList.add('hidden');
      imgEl.classList.remove('hidden');
    };
    imgEl.src = streamUrl;
  } else {
    imgEl.classList.add('hidden');
    phEl.classList.remove('hidden');
  }
}

function renderStatusPill() {
  var t = T();
  var pill = document.getElementById('status-pill');
  var txt = document.getElementById('status-text');
  if (!config.ha.enabled) {
    pill.className = 'status-pill status-demo';
    txt.textContent = t.statusDemo;
  } else if (runtime.haConnected) {
    pill.className = 'status-pill status-ok';
    txt.textContent = t.statusHaConnected;
  } else {
    pill.className = 'status-pill status-err';
    txt.textContent = t.statusHaError;
  }
}

function applyStaticLabels() {
  var t = T();
  var isRtl = config.lang === 'ar';
  document.documentElement.lang = config.lang;
  document.documentElement.dir = isRtl ? 'rtl' : 'ltr';

  var homeTitle = isRtl ? (config.homeNameAr || t.homeTitleDefault) : (config.homeNameEn || t.homeTitleDefault);
  var areaName = getActiveAreaName();
  var coords = getActiveCoords();
  document.getElementById('home-title').textContent = homeTitle;
  document.getElementById('location-label').textContent = areaName + ' • ' + coords.lat.toFixed(2) + '°N';
  document.getElementById('settings-btn-label').textContent = t.settings;

  document.getElementById('next-prayer-kicker').textContent = t.nextPrayerKicker;
  document.getElementById('hijri-label').textContent = t.hijriLbl;
  document.getElementById('greg-label').textContent = t.gregLbl;

  document.getElementById('weather-city').textContent = areaName;
  document.getElementById('w-hum-lbl').textContent = t.humLbl;
  document.getElementById('w-wind-lbl').textContent = t.windLbl;
  document.getElementById('w-feels-lbl').textContent = t.feelsLbl;
  document.getElementById('hourly-tap-hint').textContent = t.hourlyTapHint;

  document.getElementById('prayer-section-title').textContent =
    (isRtl ? 'مواقيت الصلاة — ' : 'Prayer Times — ') + areaName;
  document.getElementById('adhkar-btn-label').textContent = t.adhkarBtn;
  document.getElementById('adhkar-modal-title').textContent = t.adhkarTitle;
  document.getElementById('tab-adhkar-morning').textContent = t.adhkarMorning;
  document.getElementById('tab-adhkar-evening').textContent = t.adhkarEvening;
  document.getElementById('adhkar-reset-btn').textContent = t.adhkarReset;

  document.getElementById('lights-title').textContent = t.lightsTitle;
  document.getElementById('lights-manage-btn').textContent = t.manage;
  document.getElementById('scenes-label').textContent = t.scenesLbl;
  document.getElementById('ac-title').textContent = t.acTitle;
  document.getElementById('ac-manage-btn').textContent = t.manage;
  document.getElementById('ac-target-lbl').textContent = t.acTargetLbl;

  document.getElementById('notes-title').textContent = t.notesTitle;
  document.getElementById('note-input-text').placeholder = t.notePlaceholder;
  document.getElementById('note-input-author').placeholder = t.noteAuthorPlaceholder;
  document.getElementById('note-save-btn').textContent = t.noteSaveBtn;
  var addFormOpen = !document.getElementById('note-add-form').classList.contains('hidden');
  document.getElementById('notes-add-toggle-btn').textContent = addFormOpen ? t.notesCloseBtn : t.notesAddBtn;

  var tagSel = document.getElementById('note-input-tag');
  tagSel.options[0].text = t.tagGeneral;
  tagSel.options[1].text = t.tagShopping;
  tagSel.options[2].text = t.tagImportant;

  document.getElementById('cameras-title').textContent = t.camerasTitle;
  document.getElementById('cam-refresh-btn').textContent = t.camRefresh;
  document.getElementById('cam-manage-btn').textContent = t.manage;
  document.getElementById('cam-status-mode').textContent = t.camDemoBadge;
  document.getElementById('cam-expand-hint').textContent = t.camExpandHint;

  // Settings Modal Labels
  document.getElementById('modal-title').textContent = t.modalTitle;
  document.getElementById('modal-subtitle').textContent = t.modalSub;
  document.getElementById('stab-general').textContent = t.stabGeneral;
  document.getElementById('stab-widgets').textContent = t.stabWidgets;
  document.getElementById('stab-devices').textContent = t.stabDevices;
  document.getElementById('stab-ha').textContent = t.stabHa;
  document.getElementById('set-lang-lbl').textContent = t.setLangLbl;
  document.getElementById('opt-lang-ar').textContent = t.optLangAr;
  document.getElementById('opt-lang-en').textContent = t.optLangEn;
  document.getElementById('set-location-lbl').textContent = t.setLocationLbl;
  document.getElementById('btn-detect-loc').textContent = t.locDetectBtn;
  document.getElementById('set-location-hint').textContent = t.locDetectHttpHint;
  document.getElementById('set-style-lbl').textContent = t.setStyleLbl;
  document.getElementById('opt-style-hotel').textContent = t.optStyleHotel;
  document.getElementById('opt-style-atmospheric').textContent = t.optStyleAtmospheric;
  document.getElementById('opt-style-console').textContent = t.optStyleConsole;
  document.getElementById('set-style-hint').textContent = t.setStyleHint;
  document.getElementById('set-theme-lbl').textContent = t.setThemeLbl;
  document.getElementById('opt-theme-auto').textContent = t.optThemeAuto;
  document.getElementById('opt-theme-dark').textContent = t.optThemeDark;
  document.getElementById('opt-theme-light').textContent = t.optThemeLight;
  document.getElementById('set-theme-hint').textContent = t.setThemeHint;
  document.getElementById('set-clock-lbl').textContent = t.setClockLbl;
  document.getElementById('opt-clock-12').textContent = t.optClock12;
  document.getElementById('opt-clock-24').textContent = t.optClock24;
  document.getElementById('set-home-name-lbl').textContent = t.setHomeNameLbl;
  document.getElementById('btn-save-home-name').textContent = t.save;
  document.getElementById('btn-reset-all').textContent = t.resetAll;
  document.getElementById('widgets-tab-hint').textContent = t.widgetsTabHint;
  document.getElementById('btn-reset-widget-order').textContent = t.widgetsResetOrder;
  document.getElementById('widgets-sub-title').textContent = t.widgetsSubTitle;
  document.getElementById('mgr-lights-title').textContent = t.mgrLightsTitle;
  document.getElementById('mgr-ac-title').textContent = t.mgrAcTitle;
  document.getElementById('mgr-cam-title').textContent = t.mgrCamTitle;
  document.getElementById('btn-add-light').textContent = t.add;
  document.getElementById('btn-add-ac').textContent = t.add;
  document.getElementById('btn-add-cam').textContent = t.add;
  document.getElementById('ha-url-lbl').textContent = t.haUrlLbl;
  document.getElementById('ha-token-lbl').textContent = t.haTokenLbl;
  document.getElementById('ha-proxy-lbl').textContent = t.haProxyLbl;
  document.getElementById('btn-ha-connect').textContent = t.haConnectBtn;
  document.getElementById('btn-ha-discover').textContent = t.haDiscoverBtn;
  document.getElementById('btn-ha-disconnect').textContent = t.haDisconnectBtn;
  document.getElementById('ha-disc-title').textContent = t.haDiscTitle;
  document.getElementById('ha-disc-hint').textContent = t.haDiscHint;
  document.getElementById('modal-done-btn').textContent = t.done;

  renderStatusPill();
}

function renderAll() {
  applyStaticLabels();
  applyWidgetVisibility();
  renderClockAndPrayers();
  renderWeather();
  renderLights();
  renderScenes();
  renderAC();
  renderNotes();
  renderCameras();
  renderSettingsContent();
}

/* ============================================================================
   ADHKAR COMPACT POPOVER (Morning & Evening with Tap-to-Count)
   ============================================================================ */
function toggleAdhkarPanel() {
  var el = document.getElementById('adhkar-backdrop');
  if (el.classList.contains('hidden')) {
    var h = (new Date()).getHours();
    runtime.adhkarPeriod = h < 15 ? 'morning' : 'evening';
    renderAdhkarList();
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

function closeAdhkarPanel() {
  document.getElementById('adhkar-backdrop').classList.add('hidden');
}

function closeAdhkarOnBackdrop(ev) {
  if (ev.target && ev.target.id === 'adhkar-backdrop') closeAdhkarPanel();
}

function setAdhkarPeriod(period) {
  runtime.adhkarPeriod = period;
  renderAdhkarList();
}

function renderAdhkarList() {
  var isMorn = runtime.adhkarPeriod === 'morning';
  document.getElementById('tab-adhkar-morning').className = 'adhkar-tab' + (isMorn ? ' is-active' : '');
  document.getElementById('tab-adhkar-evening').className = 'adhkar-tab' + (!isMorn ? ' is-active' : '');

  var list = ADHKAR_DATA[runtime.adhkarPeriod] || [];
  var t = T();
  var html = '';
  for (var i = 0; i < list.length; i++) {
    var d = list[i];
    var cur = runtime.adhkarCounts[d.id] || 0;
    var done = cur >= d.target;
    var badge = done ? ('✓ ' + t.adhkarDone) : (cur + ' / ' + d.target);
    html +=
      '<div class="dhikr-item' + (done ? ' is-done' : '') + '" onclick="tapDhikr(\'' + d.id + '\', ' + d.target + ')">' +
        '<div class="dhikr-top">' +
          '<span class="dhikr-title">' + escHtml(d.title) + '</span>' +
          '<span class="dhikr-counter tabular' + (done ? ' is-done' : '') + '">' + badge + '</span>' +
        '</div>' +
        '<div class="dhikr-text">' + escHtml(d.text) + '</div>' +
      '</div>';
  }
  document.getElementById('adhkar-list').innerHTML = html;
}

function tapDhikr(id, target) {
  var cur = runtime.adhkarCounts[id] || 0;
  if (cur < target) {
    runtime.adhkarCounts[id] = cur + 1;
    saveAdhkarCounts();
    renderAdhkarList();
  }
}

function resetAdhkarCounts() {
  var list = ADHKAR_DATA[runtime.adhkarPeriod] || [];
  for (var i = 0; i < list.length; i++) {
    delete runtime.adhkarCounts[list[i].id];
  }
  saveAdhkarCounts();
  renderAdhkarList();
}

/* ============================================================================
   INTERACTIVE DEVICE CONTROLS (LOCAL + LIVE HOME ASSISTANT)
   ============================================================================ */
function toggleLight(idx) {
  var l = config.lights[idx];
  if (!l) return;
  l.on = !l.on;
  runtime.activeScene = '';
  saveConfig();
  renderLights();
  renderScenes();

  if (config.ha.enabled && l.entityId) {
    var svc = l.on ? 'turn_on' : 'turn_off';
    var payload = { entity_id: l.entityId };
    if (l.on) payload.brightness_pct = l.brightness;
    callHAService('light', svc, payload);
  }
}

function setLightBrightness(idx, val) {
  var l = config.lights[idx];
  if (!l) return;
  l.brightness = parseInt(val, 10);
  l.on = true;
  saveConfig();
  renderLights();

  if (config.ha.enabled && l.entityId) {
    callHAService('light', 'turn_on', { entity_id: l.entityId, brightness_pct: l.brightness });
  }
}

function toggleAllLights() {
  var anyOn = false;
  for (var i = 0; i < config.lights.length; i++) {
    if (config.lights[i].on) { anyOn = true; break; }
  }
  for (var j = 0; j < config.lights.length; j++) {
    config.lights[j].on = !anyOn;
    if (config.ha.enabled && config.lights[j].entityId) {
      callHAService('light', !anyOn ? 'turn_on' : 'turn_off', { entity_id: config.lights[j].entityId });
    }
  }
  runtime.activeScene = '';
  saveConfig();
  renderLights();
  renderScenes();
}

function applyScene(sceneId) {
  runtime.activeScene = sceneId;
  for (var i = 0; i < config.lights.length; i++) {
    var l = config.lights[i];
    if (sceneId === 'relax') {
      l.on = (i < 2);
      l.brightness = 55;
    } else if (sceneId === 'guests') {
      l.on = true;
      l.brightness = 100;
    } else if (sceneId === 'sleep' || sceneId === 'away') {
      l.on = false;
    }
    if (config.ha.enabled && l.entityId) {
      callHAService('light', l.on ? 'turn_on' : 'turn_off', l.on ? { entity_id: l.entityId, brightness_pct: l.brightness } : { entity_id: l.entityId });
    }
  }

  for (var a = 0; a < config.acs.length; a++) {
    var ac = config.acs[a];
    if (sceneId === 'away') {
      ac.on = false;
    } else if (sceneId === 'guests') {
      ac.on = true;
      ac.temp = 20;
    } else if (sceneId === 'sleep') {
      ac.on = (a === config.acs.length - 1);
      if (ac.on) ac.temp = 19;
    } else if (sceneId === 'relax') {
      ac.on = (a === 0);
      if (ac.on) ac.temp = 21;
    }
    if (config.ha.enabled && ac.entityId) {
      syncAcToHA(ac);
    }
  }

  saveConfig();
  renderLights();
  renderScenes();
  renderAC();
}

function selectAc(idx) {
  runtime.activeAcIndex = idx;
  renderAC();
}

function toggleAcPower() {
  var ac = config.acs[runtime.activeAcIndex];
  if (!ac) return;
  ac.on = !ac.on;
  saveConfig();
  renderAC();
  if (config.ha.enabled && ac.entityId) syncAcToHA(ac);
}

function adjustAcTemp(delta) {
  var ac = config.acs[runtime.activeAcIndex];
  if (!ac) return;
  ac.on = true;
  ac.temp = Math.max(16, Math.min(30, ac.temp + delta));
  saveConfig();
  renderAC();
  if (config.ha.enabled && ac.entityId) syncAcToHA(ac);
}

function setAcMode(mode) {
  var ac = config.acs[runtime.activeAcIndex];
  if (!ac) return;
  ac.on = true;
  ac.mode = mode;
  saveConfig();
  renderAC();
  if (config.ha.enabled && ac.entityId) syncAcToHA(ac);
}

function syncAcToHA(ac) {
  if (!ac.on) {
    callHAService('climate', 'set_hvac_mode', { entity_id: ac.entityId, hvac_mode: 'off' });
    return;
  }
  var haMode = ac.mode === 'fan' ? 'fan_only' : (ac.mode === 'auto' ? 'auto' : 'cool');
  callHAService('climate', 'set_hvac_mode', { entity_id: ac.entityId, hvac_mode: haMode });
  callHAService('climate', 'set_temperature', { entity_id: ac.entityId, temperature: ac.temp });
}

/* ============================================================================
   FAMILY NOTES HANDLERS
   ============================================================================ */
function toggleAddNoteForm() {
  var form = document.getElementById('note-add-form');
  form.classList.toggle('hidden');
  var isOpen = !form.classList.contains('hidden');
  document.getElementById('notes-add-toggle-btn').textContent = isOpen ? T().notesCloseBtn : T().notesAddBtn;
  if (isOpen) {
    document.getElementById('note-input-text').focus();
  }
}

function addFamilyNote() {
  var textEl = document.getElementById('note-input-text');
  var authorEl = document.getElementById('note-input-author');
  var tagEl = document.getElementById('note-input-tag');
  var text = (textEl.value || '').replace(/^\s+|\s+$/g, '');
  if (!text) return;

  config.notes.unshift({
    id: 'n_' + (new Date()).getTime(),
    text: text,
    author: (authorEl.value || '').replace(/^\s+|\s+$/g, ''),
    tag: tagEl.value || 'general',
    done: false
  });
  textEl.value = '';
  authorEl.value = '';
  document.getElementById('note-add-form').classList.add('hidden');
  document.getElementById('notes-add-toggle-btn').textContent = T().notesAddBtn;
  saveConfig();
  renderNotes();
}

function toggleNoteDone(idx) {
  if (!config.notes[idx]) return;
  config.notes[idx].done = !config.notes[idx].done;
  saveConfig();
  renderNotes();
}

function deleteFamilyNote(idx) {
  config.notes.splice(idx, 1);
  saveConfig();
  renderNotes();
}

/* ============================================================================
   SECURITY CAMERA HANDLERS
   ============================================================================ */
function selectCamera(idx) {
  runtime.activeCamIndex = idx;
  renderCameras();
}

function refreshActiveCamera() {
  renderCameras();
}

function openCameraFullscreen() {
  var cams = config.cameras || [];
  var cam = cams[runtime.activeCamIndex];
  if (!cam) return;
  document.getElementById('camera-modal-title').textContent = itemLabel(cam);
  var img = document.getElementById('camera-modal-img');
  var empty = document.getElementById('camera-modal-empty');
  var url = buildCameraStreamUrl(cam);

  if (url) {
    img.src = url;
    img.classList.remove('hidden');
    empty.classList.add('hidden');
  } else {
    img.classList.add('hidden');
    empty.classList.remove('hidden');
  }
  document.getElementById('camera-modal').classList.remove('hidden');
}

function closeCameraFullscreen() {
  document.getElementById('camera-modal').classList.add('hidden');
}

function closeCameraFullscreenOnBackdrop(ev) {
  if (ev.target && ev.target.id === 'camera-modal') closeCameraFullscreen();
}

/* ============================================================================
   HOME ASSISTANT REST API INTEGRATION & AUTO-DISCOVERY
   ============================================================================ */
function getHABaseUrl() {
  if (config.ha.useProxy) return '/ha-proxy';
  return (config.ha.url || '').replace(/\/+$/, '');
}

function getHAHeaders() {
  var h = { 'Authorization': 'Bearer ' + (config.ha.token || '') };
  if (config.ha.useProxy && config.ha.url) {
    h['X-HA-Target'] = config.ha.url.replace(/\/+$/, '');
  }
  return h;
}

function callHAService(domain, service, payload) {
  if (!config.ha.enabled || !config.ha.url || !config.ha.token) return;
  var url = getHABaseUrl() + '/api/services/' + domain + '/' + service;
  httpPostJson(url, payload, function(err) {
    if (err) {
      runtime.haConnected = false;
      renderStatusPill();
    }
  }, getHAHeaders());
}

function pollHAStates() {
  if (!config.ha.enabled || !config.ha.url || !config.ha.token) return;
  var url = getHABaseUrl() + '/api/states';
  httpGetJson(url, function(err, states) {
    if (err || !states || !states.length) {
      runtime.haConnected = false;
      renderStatusPill();
      return;
    }
    runtime.haConnected = true;
    renderStatusPill();

    var byId = {};
    for (var i = 0; i < states.length; i++) {
      byId[states[i].entity_id] = states[i];
    }

    var changedLights = false;
    for (var l = 0; l < config.lights.length; l++) {
      var light = config.lights[l];
      if (light.entityId && byId[light.entityId]) {
        var st = byId[light.entityId];
        light.on = (st.state === 'on');
        if (st.attributes && typeof st.attributes.brightness === 'number') {
          light.brightness = Math.max(10, Math.round((st.attributes.brightness / 255) * 100));
        }
        changedLights = true;
      }
    }

    var changedAc = false;
    for (var a = 0; a < config.acs.length; a++) {
      var ac = config.acs[a];
      if (ac.entityId && byId[ac.entityId]) {
        var ast = byId[ac.entityId];
        ac.on = (ast.state !== 'off' && ast.state !== 'unavailable');
        if (ast.state === 'fan_only') ac.mode = 'fan';
        else if (ast.state === 'auto' || ast.state === 'heat_cool') ac.mode = 'auto';
        else if (ast.state === 'cool') ac.mode = 'cool';
        if (ast.attributes) {
          if (typeof ast.attributes.temperature === 'number') ac.temp = Math.round(ast.attributes.temperature);
          if (typeof ast.attributes.current_temperature === 'number') ac.roomTemp = Math.round(ast.attributes.current_temperature);
        }
        changedAc = true;
      }
    }

    if (changedLights) renderLights();
    if (changedAc) renderAC();
  }, getHAHeaders());
}

function showHAFeedback(msg, type) {
  var el = document.getElementById('ha-feedback');
  el.textContent = msg;
  el.className = 'ha-feedback is-' + type;
}

function saveAndConnectHA() {
  var t = T();
  var urlVal = (document.getElementById('input-ha-url').value || '').replace(/^\s+|\s+$/g, '').replace(/\/+$/, '');
  var tokVal = (document.getElementById('input-ha-token').value || '').replace(/^\s+|\s+$/g, '');
  var useProxy = document.getElementById('input-ha-use-proxy').checked;

  if (!urlVal || !tokVal) {
    showHAFeedback(t.haNeedCreds, 'err');
    return;
  }

  config.ha.url = urlVal;
  config.ha.token = tokVal;
  config.ha.useProxy = useProxy;
  config.ha.enabled = true;
  saveConfig();

  showHAFeedback(t.haTesting, 'info');
  httpGetJson(getHABaseUrl() + '/api/', function(err, data) {
    if (!err && data) {
      runtime.haConnected = true;
      showHAFeedback(t.haConnectedOk, 'ok');
      renderStatusPill();
      pollHAStates();
    } else {
      runtime.haConnected = false;
      showHAFeedback(t.haConnectFail, 'err');
      renderStatusPill();
    }
  }, getHAHeaders());
}

function discoverHADevices() {
  var t = T();
  if (!config.ha.url || !config.ha.token) {
    saveAndConnectHA();
    return;
  }
  showHAFeedback(t.haTesting, 'info');
  httpGetJson(getHABaseUrl() + '/api/states', function(err, states) {
    if (err || !states) {
      showHAFeedback(t.haConnectFail, 'err');
      return;
    }
    runtime.haConnected = true;
    renderStatusPill();

    var found = [];
    for (var i = 0; i < states.length; i++) {
      var id = states[i].entity_id || '';
      if (id.indexOf('light.') === 0 || id.indexOf('climate.') === 0 || id.indexOf('camera.') === 0) {
        var friendly = (states[i].attributes && states[i].attributes.friendly_name) ? states[i].attributes.friendly_name : id;
        found.push({ entityId: id, name: friendly, domain: id.split('.')[0] });
      }
    }
    runtime.haDiscovered = found;
    if (found.length === 0) {
      showHAFeedback(t.haNoEntities, 'info');
      document.getElementById('ha-discovered-wrap').classList.add('hidden');
      return;
    }
    showHAFeedback(t.haConnectedOk + ' (' + found.length + ')', 'ok');
    renderHADiscoveredList();
  }, getHAHeaders());
}

function renderHADiscoveredList() {
  var t = T();
  var wrap = document.getElementById('ha-discovered-wrap');
  var html = '';
  for (var i = 0; i < runtime.haDiscovered.length; i++) {
    var d = runtime.haDiscovered[i];
    html +=
      '<div class="mgr-item">' +
        '<div>' +
          '<div class="mgr-item-name">' + escHtml(d.name) + '</div>' +
          '<div class="mgr-item-sub">' + escHtml(d.entityId) + '</div>' +
        '</div>' +
        '<button type="button" class="btn-mini gold-btn-mini" onclick="addDiscoveredHA(' + i + ')">' + escHtml(t.add) + '</button>' +
      '</div>';
  }
  document.getElementById('ha-discovered-list').innerHTML = html;
  wrap.classList.remove('hidden');
}

function addDiscoveredHA(idx) {
  var d = runtime.haDiscovered[idx];
  if (!d) return;
  if (d.domain === 'light') {
    config.lights.push({ id: 'l_' + (new Date()).getTime(), ar: d.name, en: d.name, entityId: d.entityId, on: false, brightness: 80 });
    config.widgets.lights = true;
  } else if (d.domain === 'climate') {
    config.acs.push({ id: 'ac_' + (new Date()).getTime(), ar: d.name, en: d.name, entityId: d.entityId, on: false, temp: 21, roomTemp: 23, mode: 'cool' });
    config.widgets.ac = true;
  } else if (d.domain === 'camera') {
    config.cameras.push({ id: 'cam_' + (new Date()).getTime(), ar: d.name, en: d.name, url: d.entityId, type: 'ha', refreshSec: 5 });
    config.widgets.cameras = true;
  }
  saveConfig();
  renderAll();
  pollHAStates();
  showHAFeedback(T().haAddedMsg + ' ' + d.name, 'ok');
}

function disconnectHA() {
  config.ha.enabled = false;
  runtime.haConnected = false;
  saveConfig();
  renderStatusPill();
  document.getElementById('ha-feedback').className = 'ha-feedback hidden';
  document.getElementById('ha-discovered-wrap').classList.add('hidden');
}

/* ============================================================================
   SETTINGS MODAL & MANAGERS (General, Widgets, Rooms/Devices, HA)
   ============================================================================ */
function openSettings(tab) {
  runtime.activeSettingsTab = tab || 'general';
  renderSettingsContent();
  switchSettingsTab(runtime.activeSettingsTab);
  document.getElementById('settings-modal').classList.remove('hidden');
}

function closeSettings() {
  document.getElementById('settings-modal').classList.add('hidden');
}

function closeSettingsOnBackdrop(ev) {
  if (ev.target && ev.target.id === 'settings-modal') closeSettings();
}

function switchSettingsTab(tab) {
  runtime.activeSettingsTab = tab;
  var tabs = ['general', 'widgets', 'devices', 'ha'];
  for (var i = 0; i < tabs.length; i++) {
    var id = tabs[i];
    var btn = document.getElementById('stab-' + id);
    var pane = document.getElementById('spane-' + id);
    if (id === tab) {
      btn.classList.add('is-active');
      pane.classList.remove('hidden');
    } else {
      btn.classList.remove('is-active');
      pane.classList.add('hidden');
    }
  }
}

function renderSettingsContent() {
  var t = T();

  // General tab states
  document.getElementById('opt-lang-ar').className = 'choice-btn' + (config.lang === 'ar' ? ' is-active' : '');
  document.getElementById('opt-lang-en').className = 'choice-btn' + (config.lang === 'en' ? ' is-active' : '');
  var curStyle = config.style || 'hotel';
  document.getElementById('opt-style-hotel').className = 'choice-btn' + (curStyle === 'hotel' ? ' is-active' : '');
  document.getElementById('opt-style-atmospheric').className = 'choice-btn' + (curStyle === 'atmospheric' ? ' is-active' : '');
  document.getElementById('opt-style-console').className = 'choice-btn' + (curStyle === 'console' ? ' is-active' : '');
  document.getElementById('opt-theme-auto').className = 'choice-btn' + (config.themeMode === 'auto' ? ' is-active' : '');
  document.getElementById('opt-theme-dark').className = 'choice-btn' + (config.themeMode === 'dark' ? ' is-active' : '');
  document.getElementById('opt-theme-light').className = 'choice-btn' + (config.themeMode === 'light' ? ' is-active' : '');
  document.getElementById('opt-clock-12').className = 'choice-btn' + (!config.clock24 ? ' is-active' : '');
  document.getElementById('opt-clock-24').className = 'choice-btn' + (config.clock24 ? ' is-active' : '');

  var nameInput = document.getElementById('input-home-name');
  if (nameInput) nameInput.value = config.lang === 'ar' ? config.homeNameAr : config.homeNameEn;

  // Populate Kuwait Areas dropdown
  var areaSel = document.getElementById('select-kuwait-area');
  if (areaSel) {
    var optsHtml = '';
    for (var ai = 0; ai < KUWAIT_AREAS.length; ai++) {
      var arItem = KUWAIT_AREAS[ai];
      var lbl = config.lang === 'ar' ? arItem.ar : arItem.en;
      if (arItem.id === 'auto' && config.location && config.location.mode === 'auto') {
        lbl = lbl + ' (' + getActiveAreaName() + ')';
      }
      var selAttr = (config.location && config.location.areaId === arItem.id) ? ' selected' : '';
      optsHtml += '<option value="' + arItem.id + '"' + selAttr + '>' + escHtml(lbl) + '</option>';
    }
    areaSel.innerHTML = optsHtml;
  }

  // Widgets tab (Reorderable with Up/Down + Visibility Switches)
  var order = normalizeWidgetOrder(config.widgetOrder);
  var wHtml = '';
  for (var i = 0; i < order.length; i++) {
    var wk = order[i];
    var isCore = (wk === 'clock');
    var on = isCore ? true : !!config.widgets[wk];
    var upDisabled = (i === 0) ? ' disabled' : '';
    var downDisabled = (i === order.length - 1) ? ' disabled' : '';

    var rightControl = isCore
      ? '<span class="core-badge">' + escHtml(t.widgetAlwaysOn) + '</span>'
      : '<div class="switch-track' + (on ? ' is-on' : '') + '" onclick="toggleWidgetSetting(\'' + wk + '\')" style="cursor:pointer;"><div class="switch-knob"></div></div>';

    wHtml +=
      '<div class="toggle-row">' +
        '<div class="widget-row-left">' +
          '<span class="order-num tabular">' + (i + 1) + '</span>' +
          '<span class="toggle-row-title">' + escHtml(t.widgetNames[wk]) + '</span>' +
        '</div>' +
        '<div class="widget-row-controls">' +
          '<button type="button" class="order-btn" onclick="moveWidgetOrder(\'' + wk + '\', -1)"' + upDisabled + ' aria-label="Move Up">▲</button>' +
          '<button type="button" class="order-btn" onclick="moveWidgetOrder(\'' + wk + '\', 1)"' + downDisabled + ' aria-label="Move Down">▼</button>' +
          rightControl +
        '</div>' +
      '</div>';
  }
  document.getElementById('widgets-toggle-list').innerHTML = wHtml;

  // Sub-option toggle (Quick Scenes inside Lights)
  var scenesOn = !!config.widgets.scenes;
  document.getElementById('widgets-extra-list').innerHTML =
    '<div class="toggle-row toggle-row-clickable" onclick="toggleWidgetSetting(\'scenes\')">' +
      '<span class="toggle-row-title">' + escHtml(t.widgetNames.scenes) + '</span>' +
      '<div class="switch-track' + (scenesOn ? ' is-on' : '') + '"><div class="switch-knob"></div></div>' +
    '</div>';

  // Devices manager — Lights
  var lHtml = '';
  for (var l = 0; l < config.lights.length; l++) {
    var lt = config.lights[l];
    lHtml +=
      '<div class="mgr-item">' +
        '<div>' +
          '<div class="mgr-item-name">' + escHtml(itemLabel(lt)) + '</div>' +
          (lt.entityId ? '<div class="mgr-item-sub">' + escHtml(lt.entityId) + '</div>' : '') +
        '</div>' +
        '<button type="button" class="btn-danger-outline" style="height:32px;padding:0 10px;" onclick="removeLightRoom(' + l + ')">' + escHtml(t.del) + '</button>' +
      '</div>';
  }
  document.getElementById('mgr-lights-list').innerHTML = lHtml;

  // Devices manager — AC
  var aHtml = '';
  for (var a = 0; a < config.acs.length; a++) {
    var ac = config.acs[a];
    aHtml +=
      '<div class="mgr-item">' +
        '<div>' +
          '<div class="mgr-item-name">' + escHtml(itemLabel(ac)) + '</div>' +
          (ac.entityId ? '<div class="mgr-item-sub">' + escHtml(ac.entityId) + '</div>' : '') +
        '</div>' +
        '<button type="button" class="btn-danger-outline" style="height:32px;padding:0 10px;" onclick="removeAcRoom(' + a + ')">' + escHtml(t.del) + '</button>' +
      '</div>';
  }
  document.getElementById('mgr-ac-list').innerHTML = aHtml;

  // Devices manager — Cameras
  var cHtml = '';
  for (var c = 0; c < config.cameras.length; c++) {
    var cam = config.cameras[c];
    cHtml +=
      '<div class="mgr-item">' +
        '<div>' +
          '<div class="mgr-item-name">' + escHtml(itemLabel(cam)) + '</div>' +
          '<div class="mgr-item-sub">' + escHtml(cam.type.toUpperCase() + (cam.url ? ' • ' + cam.url : ' • Demo')) + '</div>' +
        '</div>' +
        '<button type="button" class="btn-danger-outline" style="height:32px;padding:0 10px;" onclick="removeCameraItem(' + c + ')">' + escHtml(t.del) + '</button>' +
      '</div>';
  }
  document.getElementById('mgr-cam-list').innerHTML = cHtml;

  // HA inputs
  document.getElementById('input-ha-url').value = config.ha.url || '';
  document.getElementById('input-ha-token').value = config.ha.token || '';
  document.getElementById('input-ha-use-proxy').checked = !!config.ha.useProxy;
}

function setLang(lang) {
  config.lang = lang;
  saveConfig();
  renderAll();
}

function setDashboardStyle(styleId) {
  config.style = styleId || 'hotel';
  if (config.style !== 'hotel') {
    runtime.dockView = 'all';
  }
  saveConfig();
  applyWidgetVisibility();
  renderClockAndPrayers();
  renderSettingsContent();
}

function setThemeMode(mode) {
  config.themeMode = mode;
  saveConfig();
  renderClockAndPrayers();
  renderSettingsContent();
}

function cycleThemeQuick() {
  var order = ['auto', 'dark', 'light'];
  var idx = order.indexOf(config.themeMode);
  config.themeMode = order[(idx + 1) % order.length];
  saveConfig();
  renderClockAndPrayers();
  renderSettingsContent();
}

function setClock24(val) {
  config.clock24 = !!val;
  saveConfig();
  renderClockAndPrayers();
  renderSettingsContent();
}

function saveHomeName() {
  var val = (document.getElementById('input-home-name').value || '').replace(/^\s+|\s+$/g, '');
  if (!val) return;
  if (config.lang === 'ar') config.homeNameAr = val;
  else config.homeNameEn = val;
  saveConfig();
  applyStaticLabels();
}

function toggleWidgetSetting(key) {
  config.widgets[key] = !config.widgets[key];
  saveConfig();
  applyWidgetVisibility();
  renderSettingsContent();
}

function moveWidgetOrder(key, delta) {
  var order = normalizeWidgetOrder(config.widgetOrder);
  var idx = order.indexOf(key);
  var targetIdx = idx + delta;
  if (idx === -1 || targetIdx < 0 || targetIdx >= order.length) return;
  var tmp = order[targetIdx];
  order[targetIdx] = order[idx];
  order[idx] = tmp;
  config.widgetOrder = order;
  saveConfig();
  applyWidgetVisibility();
  renderSettingsContent();
}

function resetWidgetOrder() {
  config.widgetOrder = DEFAULT_CONFIG.widgetOrder.slice();
  saveConfig();
  applyWidgetVisibility();
  renderSettingsContent();
}

function addLightRoom() {
  var nameEl = document.getElementById('add-light-name');
  var entEl = document.getElementById('add-light-entity');
  var name = (nameEl.value || '').replace(/^\s+|\s+$/g, '');
  if (!name) return;
  config.lights.push({
    id: 'l_' + (new Date()).getTime(),
    ar: name,
    en: name,
    entityId: (entEl.value || '').replace(/^\s+|\s+$/g, ''),
    on: false,
    brightness: 80
  });
  nameEl.value = '';
  entEl.value = '';
  saveConfig();
  renderLights();
  renderSettingsContent();
}

function removeLightRoom(idx) {
  config.lights.splice(idx, 1);
  saveConfig();
  renderLights();
  renderSettingsContent();
}

function addAcRoom() {
  var nameEl = document.getElementById('add-ac-name');
  var entEl = document.getElementById('add-ac-entity');
  var name = (nameEl.value || '').replace(/^\s+|\s+$/g, '');
  if (!name) return;
  config.acs.push({
    id: 'ac_' + (new Date()).getTime(),
    ar: name,
    en: name,
    entityId: (entEl.value || '').replace(/^\s+|\s+$/g, ''),
    on: false,
    temp: 21,
    roomTemp: 23,
    mode: 'cool'
  });
  nameEl.value = '';
  entEl.value = '';
  saveConfig();
  renderAC();
  renderSettingsContent();
}

function removeAcRoom(idx) {
  config.acs.splice(idx, 1);
  if (runtime.activeAcIndex >= config.acs.length) runtime.activeAcIndex = 0;
  saveConfig();
  renderAC();
  renderSettingsContent();
}

function addCameraItem() {
  var nameEl = document.getElementById('add-cam-name');
  var urlEl = document.getElementById('add-cam-url');
  var typeEl = document.getElementById('add-cam-type');
  var name = (nameEl.value || '').replace(/^\s+|\s+$/g, '');
  if (!name) return;
  config.cameras.push({
    id: 'cam_' + (new Date()).getTime(),
    ar: name,
    en: name,
    url: (urlEl.value || '').replace(/^\s+|\s+$/g, ''),
    type: typeEl.value || 'snapshot',
    refreshSec: 5
  });
  nameEl.value = '';
  urlEl.value = '';
  saveConfig();
  renderCameras();
  renderSettingsContent();
}

function removeCameraItem(idx) {
  config.cameras.splice(idx, 1);
  if (runtime.activeCamIndex >= config.cameras.length) runtime.activeCamIndex = 0;
  saveConfig();
  renderCameras();
  renderSettingsContent();
}

function resetAllSettings() {
  if (!window.confirm(T().resetConfirm)) return;
  config = deepClone(DEFAULT_CONFIG);
  saveConfig();
  renderAll();
}

function refreshAllData() {
  fetchKuwaitWeather();
  fetchKuwaitPrayerTimes();
  renderCameras();
  if (config.ha.enabled) pollHAStates();
}

/* ============================================================================
   BOOT & TIMERS
   ============================================================================ */
function registerOfflineWorker() {
  try {
    if ('serviceWorker' in navigator &&
        (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js');
    }
  } catch (e) {}
}

function boot() {
  // Disable local Python proxy automatically when hosted on static HTTPS (e.g. GitHub Pages)
  if (window.location.protocol === 'https:' && config.ha && config.ha.useProxy) {
    config.ha.useProxy = false;
    saveConfig();
  }

  registerOfflineWorker();
  renderAll();
  if (!config.location || config.location.mode === 'auto') {
    detectLocationAuto(false);
  }
  fetchKuwaitWeather();
  fetchKuwaitPrayerTimes(false);
  if (config.ha.enabled) pollHAStates();

  // Clock & Auto Day/Night check every second
  setInterval(renderClockAndPrayers, 1000);

  // Refresh Kuwait weather every 15 minutes
  setInterval(fetchKuwaitWeather, 15 * 60 * 1000);

  // Refresh Kuwait prayer times every 2 hours (handles midnight rollover)
  setInterval(fetchKuwaitPrayerTimes, 2 * 60 * 60 * 1000);

  // Refresh Snapshot cameras every 5 seconds (lightweight for iPad mini 2 RAM)
  setInterval(function() {
    if (!config.widgets.cameras || !config.cameras.length) return;
    var cam = config.cameras[runtime.activeCamIndex];
    if (cam && cam.url && cam.type !== 'mjpeg') {
      renderCameras();
    }
  }, 5000);

  // Poll Home Assistant states every 5 seconds when connected
  setInterval(function() {
    if (config.ha.enabled) pollHAStates();
  }, 5000);
}

boot();

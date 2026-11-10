// RETO: prueba propia para el reporte de estadísticas del centro de control.
//
// Contexto: el área de analítica de RutaSegura publica el reporte de estadísticas en una
// pantalla del centro de control que se actualiza constantemente. Se espera que unas
// 15 pantallas consulten /reportes/estadisticas cada 2 segundos, al mismo tiempo que
// 20 viajeros usan la aplicación de forma normal.
//
// Preguntas que debe responder la prueba:
//   1. ¿El reporte cumple su SLO (p95 < 1500 ms) con esa concurrencia?
//   2. ¿Las consultas al reporte afectan el tiempo de respuesta de los viajeros? ¿Por qué?
//
// Ejecutar:  k6 run k6/06-reto-estudiante.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { viajero, monitorServidor, prepararPrueba, cerrarPrueba } from './lib/flujo.js';
import { BASE_URL, SLO, ESCENARIO_MONITOR, TREND_STATS } from './lib/config.js';
import { crearResumen } from './lib/resumen.js';

export const options = {
  summaryTrendStats: TREND_STATS,
  scenarios: {
    viajeros: {
      executor: 'constant-vus',
      vus: 20,
      duration: '3m',
    },

    // Escenario "pantallas": 15 pantallas que consultan cada 2 s = 7,5 consultas/s, sin importar cuánto tarde el servidor.
    // Con la Ley de Little, 7,5 consultas/s × 1,5 s (el SLO) ≈ 12 VUs ocupados; se preasignan 20.
    pantallas: {
      executor: 'constant-arrival-rate',
      exec: 'pantallaControl',
      rate: 15,
      timeUnit: '2s',
      duration: '3m',
      preAllocatedVUs: 20,
      maxVUs: 50,
    },

    monitor: { ...ESCENARIO_MONITOR, duration: '3m' },
  },
  thresholds: {
    ...SLO,
    // Umbrales exclusivos del escenario "pantallas".
    'http_req_duration{scenario:pantallas}': ['p(95)<1500'],
    'http_req_failed{scenario:pantallas}': ['rate<0.01'],
  },
};

export function setup() {
  return prepararPrueba();
}

export default function () {
  viajero();
}

export function pantallaControl() {
  // Consulta del reporte con la etiqueta endpoint=estadisticas; valida status 200 y que el cuerpo traiga totalIncidentes.
  const res = http.get(`${BASE_URL}/reportes/estadisticas`, {
    tags: { endpoint: 'estadisticas', name: 'GET /reportes/estadisticas' },
  });
  check(res, {
    'pantalla: status 200': (r) => r.status === 200,
    'pantalla: trae totalIncidentes': (r) => {
      try {
        return r.json('totalIncidentes') !== undefined;
      } catch (e) {
        return false;
      }
    },
  });
}

export { monitorServidor };

export function teardown(datos) {
  cerrarPrueba(datos);
}

export const handleSummary = crearResumen('reto');

// Para comparar se corre dos veces: la segunda con la API iniciada con CACHE_ESTADISTICAS=true.
// Resultados y explicación de la diferencia: informe técnico, Actividad 8.

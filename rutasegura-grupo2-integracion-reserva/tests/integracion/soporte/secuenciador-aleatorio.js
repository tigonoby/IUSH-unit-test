// Secuenciador de Jest que baraja el ORDEN DE LOS ARCHIVOS de prueba con una semilla.
// Junto con --randomize (que baraja las pruebas dentro de cada archivo) sirve para demostrar
// que la suite no depende del orden de ejecución.
//   Semilla: variable de entorno ORDEN_SEMILLA (si no existe, se usa la hora actual).
const Sequencer = require('@jest/test-sequencer').default;

function generador(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

class SecuenciadorAleatorio extends Sequencer {
  sort(pruebas) {
    const semilla = Number(process.env.ORDEN_SEMILLA ?? Date.now());
    const azar = generador(semilla);
    const copia = [...pruebas].sort((a, b) => a.path.localeCompare(b.path));
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(azar() * (i + 1));
      [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    console.log(`[secuenciador] semilla=${semilla} orden=${copia.map((p) => p.path.split(/[\\/]/).pop()).join(', ')}`);
    return copia;
  }
}

module.exports = SecuenciadorAleatorio;

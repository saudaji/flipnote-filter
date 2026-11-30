'use strict';

// Productos espectrales log10 a intervalos de 10 nm, ISO 5-3:1995, tablas 2–4.
// Cuadratura sobre las muestras disponibles. Se excluyen las colas no tabuladas.
const bandas = {
  M: [
    [620, [2.109,4.479,5,4.899,4.578,4.252,3.875,3.491,3.099,2.687,2.269]],
    [470, [1.152,2.207,3.156,3.804,4.272,4.626,4.872,5,4.995,4.818,4.458,3.915,3.172,2.239,1.070]],
    [410, [2.103,4.111,4.632,4.871,5,4.955,4.743,4.343,3.743,2.990,1.852]],
  ],
  A: [
    [600, [2.568,4.638,5,4.871,4.604,4.286,3.900,3.551,3.165,2.776,2.383,1.970,1.551]],
    [500, [1.650,3.822,4.782,5,4.906,4.644,4.221,3.609,2.766,1.579]],
    [420, [3.602,4.819,5,4.912,4.620,4.040,2.989,1.566,0.165]],
  ],
  V: [410, [1.322,1.914,2.447,2.811,3.090,3.346,3.582,3.818,4.041,4.276,4.513,4.702,4.825,4.905,4.957,4.989,5,4.989,4.956,4.902,4.827,4.731,4.593,4.433,4.238,4.013,3.749,3.490,3.188,2.901,2.622,2.334]],
};

function lector(lambda, [inicio, logPesos]) {
  const indices = logPesos.map((_, i) => lambda.indexOf(inicio + i * 10));
  if (indices.includes(-1)) throw Error('Malla espectral incompatible');
  const pesos = logPesos.map(v => 10 ** (v - 5));
  const blanco = pesos.reduce((a, b) => a + b);
  return transmision => -Math.log10(pesos.reduce((s, w, i) => s + w * transmision[indices[i]], 0) / blanco);
}

module.exports = { bandas, lector };

#!/usr/bin/env node
/*
 * Crea la tienda y el primer usuario (dueño) en un Posnic de servidor.
 *
 * El asistente de instalación solo existe en la app de escritorio. Este script
 * hace la misma llamada (POST /api/install/add) desde dentro del servidor, con
 * POSNIC_KEY/POSNIC_SECRET del entorno, así que esas claves nunca salen de él.
 *
 * En Fly.io:
 *   fly ssh console --pty -a posnic-pos -C "node /app/scripts/create-shop.js"
 */
'use strict';
const crypto = require('node:crypto');
const readline = require('node:readline');

const BASE = `http://127.0.0.1:${process.env.PORT || 8080}`;
const { POSNIC_KEY: key, POSNIC_SECRET: secret } = process.env;

const BUSINESS_TYPES = ['', 'supermarket', 'grocery', 'kirana', 'cafe', 'bakery', 'icecream', 'textile', 'electrical', 'hardware'];

function ask(rl, question, def = '') {
  const suffix = def ? ` [${def}]` : '';
  return new Promise((resolve) => rl.question(`${question}${suffix}: `, (a) => resolve(a.trim() || def)));
}

function askHidden(rl, question) {
  return new Promise((resolve) => {
    const write = rl._writeToOutput;
    rl._writeToOutput = (s) => { if (s.includes(question)) write.call(rl, s); else write.call(rl, '*'); };
    rl.question(`${question}: `, (a) => { rl._writeToOutput = write; process.stdout.write('\n'); resolve(a); });
  });
}

async function getJSON(path) {
  const res = await fetch(BASE + path);
  const body = await res.json();
  return body.data || body;
}

async function main() {
  if (!key || !secret) {
    console.error('POSNIC_KEY y POSNIC_SECRET no están definidos en este servidor.');
    process.exit(1);
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });

  console.log('\n=== Crear tienda y usuario dueño de Posnic ===\n');
  const companyName = await ask(rl, 'Nombre de la tienda');
  const firstName = await ask(rl, 'Tu nombre');
  const lastName = await ask(rl, 'Tu apellido');
  const email = (await ask(rl, 'Correo (será tu usuario para entrar)')).toLowerCase();
  let password;
  for (;;) {
    password = await askHidden(rl, 'Contraseña (mínimo 6 caracteres)');
    const again = await askHidden(rl, 'Repite la contraseña');
    if (password.length < 6) console.log('  Muy corta, mínimo 6 caracteres.');
    else if (password !== again) console.log('  No coinciden, inténtalo de nuevo.');
    else break;
  }
  const address = await ask(rl, 'Dirección (opcional)');

  const { countries = [] } = await getJSON('/api/setting/getJSONCountry');
  let country;
  for (;;) {
    const name = await ask(rl, 'País (en inglés)', 'Mexico');
    country = countries.find((c) => c.value.toLowerCase() === name.toLowerCase());
    if (country) break;
    console.log('  No encontrado. Ejemplos: Mexico, United States, Spain, Colombia, Argentina');
  }

  let state = '';
  try {
    const data = await getJSON(`/api/setting/getJSONState?id=${encodeURIComponent(country.id)}`);
    const list = data.stateJsonArray || data.states || (Array.isArray(data) ? data : []);
    const states = list.map((s) => (typeof s === 'string' ? s : s.value || s.name)).filter(Boolean);
    if (states.length) {
      for (;;) {
        const s = await ask(rl, 'Estado / provincia', states.includes('Campeche') ? 'Campeche' : '');
        const hit = states.find((x) => x.toLowerCase() === s.toLowerCase());
        if (hit) { state = hit; break; }
        console.log(`  No encontrado. Opciones: ${states.slice(0, 40).join(', ')}${states.length > 40 ? '…' : ''}`);
      }
    }
  } catch { /* el estado es opcional */ }

  const timezone = await ask(rl, 'Zona horaria', country.value === 'Mexico' ? 'America/Merida' : 'UTC');
  let businessType;
  for (;;) {
    businessType = await ask(rl, `Tipo de negocio (${BUSINESS_TYPES.filter(Boolean).join(', ')}; vacío = general)`);
    if (BUSINESS_TYPES.includes(businessType)) break;
  }
  const demo = (await ask(rl, '¿Cargar datos de ejemplo? (s/n)', 'n')).toLowerCase().startsWith('s');
  rl.close();

  const body = {
    register_firstname: firstName,
    register_lastname: lastName,
    register_username: email,
    register_useremail: email,
    register_userpassword: password,
    register_companyname: companyName,
    register_address: address,
    register_fullnumber: '',
    register_country: country.value,
    register_countryid: String(country.id),
    register_state: state,
    register_timezone: timezone,
    register_city: '',
    register_pincode: '',
    register_license: crypto.randomBytes(12).toString('hex'),
    register_demo: demo,
    businessType,
    key,
    secret,
  };

  console.log('\nCreando la tienda…');
  const res = await fetch(`${BASE}/api/install/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok || !(result.type === 'success' || result.success)) {
    console.error(`\nNo se pudo crear (HTTP ${res.status}): ${result.message || ''}`);
    if (result.data) console.error(JSON.stringify(result.data, null, 2));
    process.exit(1);
  }

  console.log('\n✅ Tienda creada. Entra con tu correo y contraseña en /public/login.html');
  const codes = result.data && (result.data.recoveryCodes || (result.data.recovery && result.data.recovery.codes));
  if (Array.isArray(codes) && codes.length) {
    console.log('\nCÓDIGOS DE RECUPERACIÓN - guárdalos en un lugar seguro, no se vuelven a mostrar:');
    for (const c of codes) console.log('   ' + c);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

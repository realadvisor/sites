import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeEnquiryControl, foldEnquiryEntries } from '../lib/enquiry-fields.ts';

test('two headings, a repeated label and no name input become one name and one message', () => {
  const body = foldEnquiryEntries([
    ['section', 'Vos données de contact'],
    ['field.Prénom', 'Ada'],
    ['field.Nom de famille', 'Lovelace'],
    ['email', 'ada@example.com'],
    ['field.Company', 'Analytical'],
    ['phone', '+41220000000'],
    ['field.Localité', 'Genève'],
    ['section', 'Objet recherché'],
    ['field.Localité', 'Carouge'],
    ['field.Vous cherchez à', 'Acheter'],
    ['message', ''],
    ['contactReason', 'buy'],
  ]);
  assert.equal(body.name, 'Ada Lovelace');
  assert.equal(body.email, 'ada@example.com');
  assert.equal(body.phone, '+41220000000');
  assert.equal(body.contactReason, 'buy');
  assert.equal(body.section, undefined);
  assert.equal(body['field.Prénom'], undefined);
  assert.equal(body['field.Localité'], undefined);
  assert.equal(
    body.message,
    [
      'Vos données de contact',
      'Prénom : Ada',
      'Nom de famille : Lovelace',
      'Company : Analytical',
      'Localité : Genève',
      '',
      'Objet recherché',
      'Localité : Carouge',
      'Vous cherchez à : Acheter',
    ].join('\n'),
  );
});

test('a single nom or name is the visitor name, and a typed message is kept', () => {
  assert.equal(foldEnquiryEntries([['field.Nom', 'Ada'], ['email', 'ada@example.com']]).name, 'Ada');
  assert.equal(foldEnquiryEntries([['field.Name', 'Ada']]).name, 'Ada');
  const body = foldEnquiryEntries([
    ['section', 'Contact'],
    ['field.First name', 'Ada'],
    ['field.Last name', 'Lovelace'],
    ['message', 'Bonjour'],
  ]);
  assert.equal(body.name, 'Ada Lovelace');
  assert.match(body.message, /^Contact\nFirst name : Ada\nLast name : Lovelace\n\nBonjour$/);
  assert.equal(foldEnquiryEntries([['field.Prénom', 'Ada'], ['field.Nom', 'Lovelace']]).name, 'Ada Lovelace');
  assert.equal(foldEnquiryEntries([['field.Nom de famille', 'Lovelace']]).name, 'Lovelace');
  assert.equal(foldEnquiryEntries([['field.Nombre', 'Ana'], ['field.Apellidos', 'García']]).name, 'Ana García');
  assert.equal(foldEnquiryEntries([['field.Vorname', 'Ada'], ['field.Nachname', 'Lovelace']]).name, 'Ada Lovelace');
  assert.equal(foldEnquiryEntries([['field.Nome', 'Ada'], ['field.Cognome', 'Lovelace']]).name, 'Ada Lovelace');
});

test('JSON {name, email, message} is unchanged', () => {
  const body = foldEnquiryEntries([
    ['name', 'Ada'],
    ['email', 'ada@example.com'],
    ['message', 'Bonjour'],
  ]);
  assert.deepEqual(body, { name: 'Ada', email: 'ada@example.com', message: 'Bonjour' });
});

test('email, phone and a message textarea post under those names; other controls post as field.<label>', () => {
  assert.equal(describeEnquiryControl({ type: 'email', label: 'E-mail' }).name, 'email');
  assert.equal(describeEnquiryControl({ type: 'tel', label: 'Téléphone' }).name, 'phone');
  assert.equal(describeEnquiryControl({ type: 'textarea', label: 'Votre avis' }).name, 'message');
  assert.equal(describeEnquiryControl({ type: 'textarea', label: 'Nachricht' }).name, 'message');
  assert.equal(describeEnquiryControl({ type: 'textarea', label: 'Messaggio' }).name, 'message');
  assert.equal(describeEnquiryControl({ type: 'textarea', label: 'Mensaje' }).name, 'message');
  assert.equal(describeEnquiryControl({ type: 'text', label: 'Localité' }).name, 'field.Localité');
  assert.equal(describeEnquiryControl({ type: 'select', label: 'Vous cherchez à' }).name, 'field.Vous cherchez à');
  assert.equal(describeEnquiryControl({ type: 'radio', label: 'Budget', options: ['A', 'B'] }).choice, true);
});

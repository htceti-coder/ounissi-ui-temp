// Run with: node tests/stock_assignment.test.js
// A local DOM fixture checks the shared modal and status classes without Xpert.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../static/js/stock_assignment.js'), 'utf8');
const dom = new JSDOM(`<!doctype html><body class="ounissi-app">
  <section id="stock-assignments" data-save-url="/stock/assign/">
    <div id="stock-feedback" role="status"></div>
    <form id="stock-csrf"><input name="csrfmiddlewaretoken" value="csrf-test"></form>
    <button id="save-changes">Enregistrer</button>
    <table id="emplacement_table"><tbody>
      <tr data-group="A"><td><button type="button" class="toggle-button" aria-expanded="true">Masquer</button></td>
        <td><select class="group-employee"><option value="">--</option><option value="1">Employé</option></select></td>
        <td><input class="group-start" type="date"></td><td><input class="group-end" type="date"></td>
        <td><label><input type="checkbox" data-operation-id="7"> Inventaire</label></td></tr>
      <tr data-parent-group="A" data-emplacement="&lt;zone&gt;"><td></td>
        <td><select class="row-employee"><option value="">--</option><option value="1">Employé</option></select></td>
        <td><input class="row-start" type="date"></td><td><input class="row-end" type="date"></td>
        <td><label><input type="checkbox" value="7" data-operation-id="7"> Inventaire</label></td></tr>
    </tbody></table>
    <div id="confirmationModal" aria-hidden="true"><div id="modal-body"></div>
      <button id="close-button">Annuler</button><button id="confirm-save">Confirmer</button>
    </div>
  </section></body>`, {url: 'https://example.test/', runScripts: 'outside-only'});
const {window} = dom, {document} = window;
window.eval(source);
const $ = selector => document.querySelector(selector);
const set = (selector, value) => { const node = $(selector); node.value = value; node.dispatchEvent(new window.Event('change', {bubbles: true})); };

(async () => {
    const modal = $('#confirmationModal');
    assert.equal(modal.getAttribute('aria-hidden'), 'true');
    assert.equal(modal.getAttribute('style'), null, 'CSS supplies the initially hidden state');
    $('#save-changes').click();
    assert.match($('#stock-feedback').textContent, /Aucune affectation/);
    assert.equal($('#stock-feedback').className, 'app-alert app-alert--error');

    $('.toggle-button').click();
    assert.equal($('tr[data-parent-group]').hidden, true);
    assert.equal($('.toggle-button').getAttribute('aria-expanded'), 'false');
    $('.toggle-button').click();
    set('.group-employee', '1'); set('.group-start', '2026-01-02'); set('.group-end', '2026-01-03');
    const groupOperation = $('tr[data-group] input[data-operation-id]');
    groupOperation.checked = true;
    groupOperation.dispatchEvent(new window.Event('change', {bubbles: true}));
    assert.equal($('.row-employee').value, '1');
    assert.equal($('.row-start').value, '2026-01-02');
    assert.equal($('tr[data-parent-group] input[data-operation-id]').checked, true);

    $('#save-changes').click();
    assert.equal(modal.style.display, 'block');
    assert.equal(modal.getAttribute('aria-hidden'), 'false');
    assert.equal(document.activeElement.id, 'confirm-save');
    assert.match($('#modal-body li').textContent, /<zone> — Employé/);
    assert.equal($('#modal-body zone'), null, 'confirmation labels are not parsed as HTML');
    document.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape'}));
    assert.equal(modal.style.display, 'none');
    assert.equal(modal.getAttribute('aria-hidden'), 'true');
    $('#save-changes').click();
    modal.click();
    assert.equal(modal.getAttribute('aria-hidden'), 'true');

    let request;
    window.fetch = async (url, options) => {
        request = {url, headers: options.headers, body: JSON.parse(options.body)};
        return {ok: false, json: async () => ({error: 'Échec du test'})};
    };
    $('#save-changes').click();
    $('#confirm-save').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(request.url, '/stock/assign/');
    assert.equal(request.headers['X-CSRFToken'], 'csrf-test');
    assert.equal(request.body[0].emplacement, '<zone>');
    assert.equal(modal.getAttribute('aria-hidden'), 'true');
    assert.equal(modal.style.display, 'none');
    assert.equal($('#confirm-save').disabled, false);
    assert.equal($('#stock-feedback').getAttribute('role'), 'alert');
    assert.match($('#stock-feedback').textContent, /Échec du test/);
    dom.window.close();
    console.log('Stock assignment modal and status tests passed.');
})().catch(error => { console.error(error); dom.window.close(); process.exitCode = 1; });

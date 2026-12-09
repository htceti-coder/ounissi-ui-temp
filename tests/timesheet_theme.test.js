// Run with: node tests/timesheet_theme.test.js
// The server confirms the data; row classes describe that result in either theme.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../static/js/timesheet_ninja.js'), 'utf8');

function row(id, rowClass) {
    return `<tr id="row-${id}" class="${rowClass}">
      <td><input class="start_time" value="08:00"><input class="end_time" value="14:00">
      <input class="start_time_2"><input class="end_time_2"><input class="start_time_3"><input class="end_time_3">
      <select class="leave_type"><option value="NONE">Aucun</option><option value="PAID">Congé</option></select>
      <button id="btn-${id}">Enregistrer</button></td></tr>`;
}

function setup() {
    const dom = new JSDOM(`<!doctype html><body><button id="bulk-btn">Tout valider</button><table><tbody>
        ${row('1', 'w3-pale-red')}${row('2', '')}${row('new-12-2026-07-25', 'w3-pale-red')}
        </tbody></table></body>`, {url: 'https://example.test/', runScripts: 'outside-only'});
    const {window} = dom;
    window.NINJA_API_URL = '/api/timesheets/bulk-validate';
    window.CSRF_TOKEN = 'test-csrf';
    window.document.querySelector('#row-2 .leave_type').value = 'PAID';
    window.eval(source);
    const alerts = [];
    window.alert = message => alerts.push(message);
    return {dom, window, document: window.document, alerts};
}

function response(ok = true, status = 200, result = {}) {
    return {ok, status, json: async () => result};
}

(async () => {
    {
        const {dom, window, document} = setup();
        const requests = [];
        window.fetch = async (url, options) => {
            requests.push({url, headers: options.headers, body: JSON.parse(options.body)});
            return response();
        };
        await window.saveSingleLine(1);
        const work = document.getElementById('row-1');
        assert.equal(work.className, 'w3-pale-green');
        assert.equal(work.getAttribute('style'), null);
        assert.equal(document.getElementById('btn-1').textContent, 'Enregistré');
        assert.equal(requests[0].url, '/api/timesheets/bulk-validate');
        assert.equal(requests[0].headers['X-CSRFToken'], 'test-csrf');
        assert.equal(requests[0].body[0].leave_type, 'NONE');

        await window.saveSingleLine(2);
        assert.equal(document.getElementById('row-2').className, 'w3-pale-yellow');
        assert.equal(document.getElementById('row-2').getAttribute('style'), null);
        assert.equal(requests[1].body[0].leave_type, 'PAID');
        dom.window.close();
    }
    {
        const {dom, window, document, alerts} = setup();
        window.fetch = async () => response(false, 401, {detail: 'private'});
        await window.saveSingleLine(1);
        assert.equal(document.getElementById('row-1').className, 'w3-pale-red');
        assert.equal(document.getElementById('btn-1').textContent, 'Enregistrer');
        assert.match(alerts[0], /session a expiré/);
        dom.window.close();
    }
    {
        const {dom, window, document} = setup();
        let finish;
        window.fetch = () => new Promise(resolve => { finish = resolve; });
        const saving = window.saveSingleLine(1);
        document.querySelector('#row-1 .leave_type').value = 'PAID';
        finish(response());
        await saving;
        assert.equal(document.getElementById('row-1').className, 'w3-pale-green',
            'the feedback describes the submitted work record, not a later edit');
        dom.window.close();
    }
    {
        const {dom, window, document} = setup();
        const confirmations = [], requests = [];
        let confirmed = false;
        window.confirm = message => { confirmations.push(message); return confirmed; };
        window.fetch = async (_url, options) => { requests.push(JSON.parse(options.body)); return response(); };
        await window.executeBulkValidation();
        assert.equal(requests.length, 0, 'cancel leaves all records untouched');
        assert.match(confirmations[0], /2 lignes avec des anomalies/);
        confirmed = true;
        await window.executeBulkValidation();
        assert.equal(requests.length, 1);
        assert.equal(requests[0].length, 3);
        assert.equal(requests[0][2].employee_id, 12);
        assert.equal(requests[0][2].date, '2026-07-25');
        assert.equal(document.getElementById('row-1').className, 'w3-pale-green');
        assert.equal(document.getElementById('row-2').className, 'w3-pale-yellow');
        assert.equal(document.getElementById('row-new-12-2026-07-25').className, 'w3-pale-green');
        assert.equal(document.getElementById('bulk-btn').textContent, 'Liste validée');
        dom.window.close();
    }
    console.log('Timesheet theme and validation feedback tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });

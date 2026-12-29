/* Generic CRUD screen engine used by the tenant dashboard and the super admin panel. */
const Crud = {
  state: { mod:null, q:'', sort:'id', dir:'desc', page:1, filters:{} },

  open(mod){
    this.state.mod = mod;
    this.state.q = ''; this.state.page = 1; this.state.filters = {};
    this.state.sort = 'id'; this.state.dir = 'desc';
    this.render();
  },
  fieldVal(row, f){
    const v = row[f.name];
    if (f.type === 'ref') {
      const r = DB.get(f.ref, v);
      return r ? String(r[f.refLabel || 'name']) : (v || '—');
    }
    if (f.type === 'money') return DB.fmt(v);
    return v === '' || v === undefined || v === null ? '—' : String(v);
  },
  render(){
    const cfg = modById(this.state.mod);
    const screen = document.getElementById('screen');
    if(!cfg || !screen) return;
    const res = DB.list(cfg.id, {
      q: this.state.q, sort: this.state.sort, dir: this.state.dir,
      page: this.state.page, filters: this.state.filters, perPage: 8
    });
    const refFields = cfg.fields.filter(f => f.type === 'ref');
    let html = '<div class="app-topbar"><h1>' + esc(cfg.title) + '</h1><span class="spacer"></span>';
    if (cfg.readonly) {
      html += '<span class="badge">Read-only, written automatically</span>';
    } else if (cfg.protected) {
      html += '<span class="small muted">Records are never erased; use Cancel / Reverse.</span>';
    } else {
      html += '<button class="btn btn-primary" data-new="1">+ New</button>';
    }
    html += '</div>';
    html += '<div class="toolbar"><input class="input" id="q" placeholder="Search..." value="' + esc(this.state.q) + '" aria-label="Search">';
    refFields.forEach(f => {
      html += '<select class="input" data-filter="' + f.name + '" aria-label="Filter by ' + esc(f.label) + '"><option value="">All ' + esc(f.label) + '</option>' +
        DB.refOptions(f).map(o => '<option value="' + o.value + '"' + (String(this.state.filters[f.name])===String(o.value)?' selected':'') + '>' + esc(o.label) + '</option>').join('') + '</select>';
    });
    html += '<select class="input" id="sort" aria-label="Sort"><option value="id">Newest first</option><option value="id_asc" ' +
      (this.state.dir==='asc'&&this.state.sort==='id'?'selected':'') + '>Oldest first</option>';
    cfg.fields.forEach(f => {
      html += '<option value="' + f.name + (this.state.sort===f.name && this.state.dir==='asc' ? '_asc' : '') + '"' +
        (this.state.sort===f.name && this.state.dir==='desc' ? ' selected' : '') + '>Sort by ' + esc(f.label) + '</option>';
    });
    html += '</select></div>';
    if (res.rows.length === 0) {
      html += '<div class="empty"><p><strong>No ' + esc(cfg.title.toLowerCase()) + ' found.</strong></p>' +
        (this.state.q ? '<p>Try another search term.</p>' : (cfg.readonly ? '<p>Entries will appear here automatically as you use the app.</p>' : '<p>Use the + New button to add the first one.</p>')) + '</div>';
    } else {
      html += '<div class="table-wrap"><table><thead><tr><th>ID</th>' +
        cfg.fields.filter(f => !['textarea','description'].includes(f.type) && f.name !== 'note').map(f => '<th>' + esc(f.label) + '</th>').join('') +
        '<th>Actions</th></tr></thead><tbody>' +
        res.rows.map(row => '<tr><td>#' + row.id + '</td>' +
          cfg.fields.filter(f => !['textarea','description'].includes(f.type) && f.name !== 'note')
            .map(f => '<td>' + esc(this.fieldVal(row, f)) + '</td>').join('') +
          '<td><button class="btn btn-sm btn-ghost" data-view="' + row.id + '">View</button>' +
          (!cfg.readonly ? '<button class="btn btn-sm btn-ghost" data-edit="' + row.id + '">Edit</button>' : '') +
          (cfg.protected ? '<button class="btn btn-sm" data-cancel="' + row.id + '">Cancel / Reverse</button>' :
            (!cfg.readonly ? '<button class="btn btn-sm btn-ghost" data-del="' + row.id + '">Delete</button>' : '')) +
          '</td></tr>').join('') +
        '</tbody></table></div>';
      html += '<div class="pager"><span class="small muted">' + res.total + ' records, page ' + res.page + ' of ' + res.pages + '</span>' +
        '<button class="btn" data-page="1" ' + (res.page<=1?'disabled':'') + '>&laquo;</button>' +
        '<button class="btn" data-page="' + (res.page-1) + '" ' + (res.page<=1?'disabled':'') + '>Prev</button>' +
        '<button class="btn" data-page="' + (res.page+1) + '" ' + (res.page>=res.pages?'disabled':'') + '>Next</button>' +
        '<button class="btn" data-page="' + res.pages + '" ' + (res.page>=res.pages?'disabled':'') + '>&raquo;</button></div>';
    }
    screen.innerHTML = html;
    screen.dataset.mod = cfg.id;
    screen.dataset.pages = res.pages;
    this.bind(cfg);
  },
  bind(cfg){
    const screen = document.getElementById('screen');
    screen.querySelector('#q').addEventListener('input', e => {
      this.state.q = e.target.value; this.state.page = 1; this.render();
      screen.querySelector('#q').focus();
    });
    screen.querySelector('#sort').addEventListener('change', e => {
      const v = e.target.value;
      if (v === 'id') { this.state.sort='id'; this.state.dir='desc'; }
      else if (v === 'id_asc') { this.state.sort='id'; this.state.dir='asc'; }
      else if (v.endsWith('_asc')) { this.state.sort = v.slice(0,-4); this.state.dir='asc'; }
      else { this.state.sort = v; this.state.dir='desc'; }
      this.render();
    });
    screen.querySelectorAll('[data-filter]').forEach(sel => sel.addEventListener('change', e => {
      this.state.filters[sel.dataset.filter] = e.target.value; this.state.page = 1; this.render();
    }));
    screen.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => {
      this.state.page = Number(b.dataset.page); this.render();
    }));
    screen.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => this.detail(cfg, Number(b.dataset.view))));
    screen.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => this.form(cfg, Number(b.dataset.edit))));
    screen.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => this.askDelete(cfg, Number(b.dataset.del))));
    screen.querySelectorAll('[data-cancel]').forEach(b => b.addEventListener('click', () => this.askCancel(cfg, Number(b.dataset.cancel))));
    const nb = screen.querySelector('[data-new]');
    if (nb) nb.addEventListener('click', () => this.form(cfg, null));
  },
  modal(html){
    const wrap = document.getElementById('modal-backdrop');
    wrap.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' + html + '</div>';
    wrap.classList.add('open');
    wrap.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => wrap.classList.remove('open')));
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.classList.remove('open'); });
    return wrap;
  },
  closeModal(){ document.getElementById('modal-backdrop').classList.remove('open'); },
  form(cfg, id){
    const row = id ? DB.get(cfg.id, id) : {};
    let html = '<h3>' + (id ? 'Edit' : 'New') + ' ' + esc(cfg.title) + '</h3><form id="crud-form" novalidate><div class="form-grid">';
    cfg.fields.forEach(f => {
      const v = row[f.name] ?? (f.def || '');
      html += '<div class="field' + (f.type==='textarea' || f.type==='text' && f.label==='Product name' ? ' span2' : '') + '">' +
        '<label for="f-' + f.name + '">' + esc(f.label) + (f.req ? ' *' : '') + '</label>';
      if (f.type === 'textarea') {
        html += '<textarea id="f-' + f.name + '" name="' + f.name + '">' + esc(v) + '</textarea>';
      } else if (f.type === 'select') {
        html += '<select id="f-' + f.name + '" name="' + f.name + '">' +
          f.opts.map(o => '<option value="' + esc(o) + '"' + (String(v)===String(o)?' selected':'') + '>' + esc(o) + '</option>').join('') + '</select>';
      } else if (f.type === 'ref') {
        html += '<select id="f-' + f.name + '" name="' + f.name + '"><option value="">Choose...</option>' +
          DB.refOptions(f).map(o => '<option value="' + o.value + '"' + (String(v)===String(o.value)?' selected':'') + '>' + esc(o.label) + '</option>').join('') + '</select>';
      } else {
        html += '<input id="f-' + f.name + '" name="' + f.name + '" type="' + (f.type==='money'?'number':f.type==='number'?'number':f.type==='date'?'date':'text') + '"' +
          (f.step ? ' step="' + f.step + '"' : '') + (f.type==='money'||f.type==='number' ? ' min="0"' : '') + ' value="' + esc(v) + '">';
      }
      html += '<span class="error" id="err-' + f.name + '"></span></div>';
    });
    html += '</div><div class="actions"><button type="button" class="btn" data-close>Cancel</button>' +
      '<button type="submit" class="btn btn-primary">Save</button></div></form>';
    const wrap = this.modal(html);
    wrap.querySelector('#crud-form').addEventListener('submit', e => {
      e.preventDefault();
      const data = {};
      let firstErr = null;
      cfg.fields.forEach(f => {
        const el = wrap.querySelector('#f-' + f.name);
        const err = wrap.querySelector('#err-' + f.name);
        err.textContent = '';
        let v = el.value.trim();
        if (f.req && !v) { err.textContent = 'This field is required.'; firstErr = firstErr || el; }
        if (v && f.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { err.textContent = 'Enter a valid email.'; firstErr = firstErr || el; }
        if (v && (f.type === 'number' || f.type === 'money')) {
          if (Number(v) < 0) { err.textContent = 'Must be 0 or more.'; firstErr = firstErr || el; }
          v = Number(v);
        }
        if (v && f.type === 'ref' && f.ref === 'products' && f.name === 'seller' && f.name === 'product') v = Number(v);
        data[f.name] = v;
      });
      if (firstErr) { firstErr.focus(); return; }
      if (id) DB.update(cfg.id, id, data); else DB.create(cfg.id, data);
      this.closeModal();
      toast('Saved successfully.', 'success');
      this.render();
    });
  },
  detail(cfg, id){
    const row = DB.get(cfg.id, id);
    if (!row) return;
    let html = '<h3>' + esc(cfg.title) + ' #' + row.id + '</h3><dl class="dl">';
    Object.entries(row).forEach(([k,v]) => {
      if (k === 'items') {
        v = (v||[]).map(it => it.name + ' x' + it.qty + ' @ ' + DB.fmt(it.price)).join('; ');
      }
      html += '<dt>' + esc(k.replace(/_/g,' ')) + '</dt><dd>' + esc(String(v)) + '</dd>';
    });
    html += '</dl><div class="actions"><button class="btn" data-close>Close</button></div>';
    this.modal(html);
  },
  askDelete(cfg, id){
    const html = '<h3>Delete ' + esc(cfg.title) + ' #' + id + '?</h3><p>This cannot be undone.</p>' +
      '<div class="actions"><button class="btn" data-close>Keep it</button>' +
      '<button class="btn btn-danger" id="confirm-del">Delete</button></div>';
    const wrap = this.modal(html);
    wrap.querySelector('#confirm-del').addEventListener('click', () => {
      const r = DB.remove(cfg.id, id);
      this.closeModal();
      if (r.ok) { toast('Deleted.', 'success'); } else { toast(r.error, 'error'); }
      this.render();
    });
  },
  askCancel(cfg, id){
    const html = '<h3>Cancel / Reverse ' + esc(cfg.title) + ' #' + id + '?</h3>' +
      '<p>The record is never erased. A reason is required and is written to the audit log.</p>' +
      '<div class="field"><label for="cancel-reason">Reason *</label><textarea id="cancel-reason"></textarea></div>' +
      '<div class="actions"><button class="btn" data-close>Keep it</button>' +
      '<button class="btn btn-danger" id="confirm-cancel">Confirm</button></div>';
    const wrap = this.modal(html);
    wrap.querySelector('#confirm-cancel').addEventListener('click', () => {
      const reason = wrap.querySelector('#cancel-reason').value.trim();
      if (!reason) { toast('Please enter a reason.', 'error'); return; }
      const r = DB.cancel(cfg.id, id, reason);
      this.closeModal();
      if (r.ok) { toast('Cancelled with reason.', 'success'); } else { toast(r.error, 'error'); }
      this.render();
    });
  }
};
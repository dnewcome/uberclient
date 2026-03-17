/**
 * Stub webservice for UberNote frontend development.
 * Mounts at /ubernote/services/Webservice/Service.asmx/
 * All endpoints accept POST with form-encoded params (including sessionID).
 * All responses are XML, parsed client-side by Util.decodeXML via getElementsByTagName.
 */

const express = require('express');
const crypto = require('crypto');
const router = express.Router();

router.use(express.urlencoded({ extended: true }));

// ── In-memory data store ──────────────────────────────────────────────────────

const db = {
    notes: {},
    categories: {},
    folders: {}
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function newID() {
    return crypto.randomUUID();
}

function sqlDate(d) {
    d = d || new Date();
    return d.toISOString().replace('T', ' ').slice(0, 23);
}

function escapeXml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function xml(content) {
    return `<?xml version="1.0" encoding="utf-8"?><result>${content}</result>`;
}

// ── Session ───────────────────────────────────────────────────────────────────

router.post('/UserSessionClose', (req, res) => {
    res.type('application/xml').send(xml('<ok>true</ok>'));
});

router.post('/userSessionLog', (req, res) => {
    res.type('application/xml').send(xml('<ok>true</ok>'));
});

// ── User Preferences ──────────────────────────────────────────────────────────

router.post('/UserPreferencesLoad', (req, res) => {
    res.type('application/xml').send(xml(`
        <Trash_Confirm_Flag>true</Trash_Confirm_Flag>
        <new_note_category_action>0</new_note_category_action>
        <note_sort_order>1</note_sort_order>
        <search_trash>false</search_trash>
        <category_count_display>0</category_count_display>
        <note_context>true</note_context>
    `));
});

router.post('/UserPreferencesSetAskOnTrashFlag', (req, res) => {
    res.type('application/xml').send(xml('<ok>true</ok>'));
});
router.post('/UserPreferencesSetSortOrder', (req, res) => {
    res.type('application/xml').send(xml('<ok>true</ok>'));
});
router.post('/UserPreferencesSetNewNoteCategoryAction', (req, res) => {
    res.type('application/xml').send(xml('<ok>true</ok>'));
});
router.post('/UserPreferencesSetContext', (req, res) => {
    res.type('application/xml').send(xml('<ok>true</ok>'));
});
router.post('/UserPreferencesSetCategoryCount', (req, res) => {
    res.type('application/xml').send(xml('<ok>true</ok>'));
});

// ── Notes count / master list ─────────────────────────────────────────────────

// NotesCountGet — returns system category counts + all user category IDs + folder IDs
// Used by CategoriesLoader to bootstrap the sidebar
router.post('/NotesCountGet', (req, res) => {
    const allNotes = Object.values(db.notes);
    const live = allNotes.filter(n => !n.Trash);

    const userCatXml = Object.values(db.categories).map(c => `
        <User_Categories>
            <ID>${c.ID}</ID>
            <Name>${escapeXml(c.Name)}</Name>
            <Note_Count>${c.noteCount}</Note_Count>
        </User_Categories>`).join('');

    const foldersXml = Object.values(db.folders).map(f => `
        <Folders>
            <ID>${f.ID}</ID>
            <Name>${escapeXml(f.Name)}</Name>
            <Note_Count>${f.noteCount}</Note_Count>
        </Folders>`).join('');

    res.type('application/xml').send(xml(`
        <StaticCounts>
            <all>${live.length}</all>
            <starred>${live.filter(n => n.Star).length}</starred>
            <untagged>${live.filter(n => !n.categories.length && !n.Folder).length}</untagged>
            <trashed>${allNotes.filter(n => n.Trash).length}</trashed>
            <hidden>0</hidden>
            <sharedby>0</sharedby>
            <sharedwith>0</sharedwith>
            <my>${live.length}</my>
            <nofolder>${live.filter(n => !n.Folder).length}</nofolder>
        </StaticCounts>
        ${userCatXml}
        ${foldersXml}
    `));
});

// NotesGetMaster — returns note ID list (summary view) matching filter params
router.post('/NotesGetMaster', (req, res) => {
    let notes = Object.values(db.notes);

    const trashOnly = req.body.trashOnly === 'true' || req.body.trash === 'true';
    notes = trashOnly ? notes.filter(n => n.Trash) : notes.filter(n => !n.Trash);

    if (req.body.starred === 'true') notes = notes.filter(n => n.Star);
    if (req.body.categoryID) {
        const cid = req.body.categoryID.toLowerCase();
        notes = notes.filter(n => n.categories.includes(cid));
    }
    if (req.body.folderID) {
        notes = notes.filter(n => n.Folder === req.body.folderID.toLowerCase());
    }
    if (req.body.searchTerm) {
        const term = req.body.searchTerm.toLowerCase();
        notes = notes.filter(n =>
            (n.Title || '').toLowerCase().includes(term) ||
            (n.Body || '').toLowerCase().includes(term)
        );
    }

    const noteXml = notes.map(n => `
        <notes><Note_ID>${n.Note_ID}</Note_ID></notes>`).join('');

    const catXml = notes.flatMap(n => n.categories.map(cid => `
        <note_categories>
            <Note_ID>${n.Note_ID}</Note_ID>
            <Category_ID>${cid}</Category_ID>
        </note_categories>`)).join('');

    res.type('application/xml').send(xml(`
        ${noteXml}
        ${catXml}
        <count>${notes.length}</count>
    `));
});

// ── Full note data ────────────────────────────────────────────────────────────

// NotesGet — returns full note content for a list of IDs
// IDs are passed as concatenated 36-char GUIDs (no delimiters)
router.post('/NotesGet', (req, res) => {
    const raw = req.body.NoteIDs || '';
    const ids = [];
    for (let i = 0; i + 36 <= raw.length; i += 36) {
        ids.push(raw.slice(i, i + 36).toLowerCase());
    }

    const found = ids.map(id => db.notes[id]).filter(Boolean);

    const noteXml = found.map(n => `
        <notes>
            <Note_ID>${n.Note_ID}</Note_ID>
            <Create_Dt>${sqlDate(n.Create_Dt)}</Create_Dt>
            <Update_Dt>${sqlDate(n.Update_Dt)}</Update_Dt>
            <Body>${escapeXml(n.Body)}</Body>
            <Summary>${escapeXml(n.Summary)}</Summary>
            <Title>${escapeXml(n.Title)}</Title>
            <Star>${n.Star}</Star>
            <Trash>${n.Trash}</Trash>
            <Note_Type>text</Note_Type>
            <Hidden>false</Hidden>
            <Share_Level>none</Share_Level>
            <Share_Owner></Share_Owner>
            <Share_ID></Share_ID>
            <Source_Type>client</Source_Type>
            <Update_User></Update_User>
            <Folder>${n.Folder || ''}</Folder>
            <Parent_Folder>${n.Parent_Folder || ''}</Parent_Folder>
        </notes>`).join('');

    const catXml = found.flatMap(n => n.categories.map(cid => `
        <note_categories>
            <Note_ID>${n.Note_ID}</Note_ID>
            <Category_ID>${cid}</Category_ID>
        </note_categories>`)).join('');

    res.type('application/xml').send(xml(`
        ${noteXml}
        ${catXml}
        <count>${found.length}</count>
    `));
});

// ── Note mutations ────────────────────────────────────────────────────────────

router.post('/NoteAdd', (req, res) => {
    const id = newID();
    const now = new Date();
    db.notes[id] = {
        Note_ID: id,
        Title: req.body.title || 'New Note',
        Body: req.body.body || '',
        Summary: '',
        Create_Dt: now,
        Update_Dt: now,
        Star: false,
        Trash: false,
        categories: [],
        Folder: null,
        Parent_Folder: null
    };
    res.type('application/xml').send(xml(`
        <noteID>${id}</noteID>
        <createDT>${sqlDate(now)}</createDT>
    `));
});

router.post('/NoteSave', (req, res) => {
    const id = (req.body.noteID || '').toLowerCase();
    const note = db.notes[id];
    const now = new Date();
    if (note) {
        if (req.body.title !== undefined) note.Title = req.body.title;
        if (req.body.body !== undefined) {
            note.Body = req.body.body;
            note.Summary = req.body.body.replace(/<[^>]*>/g, '').slice(0, 200);
        }
        if (req.body.star !== undefined) note.Star = req.body.star === 'true';
        if (req.body.trash !== undefined) note.Trash = req.body.trash === 'true';
        if (req.body.folderID !== undefined) note.Folder = req.body.folderID.toLowerCase() || null;
        note.Update_Dt = now;
    }
    res.type('application/xml').send(xml(`<Update_Dt>${sqlDate(now)}</Update_Dt>`));
});

router.post('/NoteRemove', (req, res) => {
    const id = (req.body.noteID || '').toLowerCase();
    delete db.notes[id];
    res.type('application/xml').send(xml('<ok>true</ok>'));
});

router.post('/NotesEmptyTrash', (req, res) => {
    Object.keys(db.notes).forEach(id => {
        if (db.notes[id].Trash) delete db.notes[id];
    });
    res.type('application/xml').send(xml('<ok>true</ok>'));
});

// ── Categories ────────────────────────────────────────────────────────────────

router.post('/UserCategoryAdd', (req, res) => {
    const id = newID();
    const now = new Date();
    db.categories[id] = { ID: id, Name: req.body.catName || 'New Tag', noteCount: 0 };
    res.type('application/xml').send(xml(`
        <catID>${id}</catID>
        <createDT>${sqlDate(now)}</createDT>
    `));
});

router.post('/UserCategoryBatchGet', (req, res) => {
    const raw = req.body.userCategoryIDs || '';
    const ids = (raw.match(/.{36}/g) || []).map(s => s.toLowerCase());
    const cats = ids.map(id => db.categories[id]).filter(Boolean);
    const catXml = cats.map(c => `
        <User_Category>
            <ID>${c.ID}</ID>
            <Name>${escapeXml(c.Name)}</Name>
            <Note_Count>${c.noteCount}</Note_Count>
        </User_Category>`).join('');
    res.type('application/xml').send(xml(catXml));
});

// ── Folders ───────────────────────────────────────────────────────────────────

router.post('/FoldersGet', (req, res) => {
    const foldersXml = Object.values(db.folders).map(f => `
        <Folders>
            <ID>${f.ID}</ID>
            <Name>${escapeXml(f.Name)}</Name>
            <Note_Count>${f.noteCount}</Note_Count>
        </Folders>`).join('');
    res.type('application/xml').send(xml(foldersXml));
});

router.post('/FolderAdd', (req, res) => {
    const id = newID();
    db.folders[id] = { ID: id, Name: req.body.folderName || 'New Folder', noteCount: 0 };
    res.type('application/xml').send(xml(`<folderID>${id}</folderID>`));
});

// ── Misc ──────────────────────────────────────────────────────────────────────

router.post('/ContactAddUpdate', (req, res) => {
    res.type('application/xml').send(xml('<ok>true</ok>'));
});

router.post('/NoteCommentAdd', (req, res) => {
    res.type('application/xml').send(xml('<ok>true</ok>'));
});

// Catch-all: log unknown methods and return empty success
router.post('*', (req, res) => {
    console.log('[stub] Unknown webservice method:', req.path, req.body);
    res.type('application/xml').send(xml('<ok>true</ok>'));
});

module.exports = router;

const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const xml2js = require('xml2js');
const fs = require('fs');
const path = require('path');

const config = require('./config.json');
const app = express();

app.use(cookieParser());

// Stub webservice — mounts at the URL Config.js points to in DebugConfig
const webserviceStub = require('./stub/webservice');
app.use('/ubernote/services/Webservice/Service.asmx', webserviceStub);

app.use(express.static(__dirname));

// Parse external_includes.xml once at startup, re-read on each request in dev
function loadIncludes(callback) {
    const xmlPath = path.join(__dirname, 'external_includes.xml');
    const xml = fs.readFileSync(xmlPath, 'utf8');
    xml2js.parseString(xml, { explicitArray: true }, callback);
}

function getFileList(doc, section, subsection) {
    try {
        const sectionNode = doc.head[section][0];
        const subsectionNode = sectionNode[subsection][0];
        const files = subsectionNode.file || [];
        return files.map(f => f.$.src);
    } catch (e) {
        return [];
    }
}

function getUpdateString() {
    if (config.cacheUpdateMode === 'version') return config.version;
    return Date.now().toString();
}

function buildStylesheetTags(doc, section, updateString) {
    return getFileList(doc, section, config.jsSubSection)
        .map(f => `<link rel='stylesheet' type='text/css' href='${section}/${f}?${updateString}'>`)
        .join('\n    ');
}

function buildScriptTags(doc, section, updateString) {
    const files = getFileList(doc, section, config.jsSubSection);
    if (config.jsSubSection === 'development') {
        return files.map(f =>
            `<script type='text/javascript' src='${section}/${f}?${updateString}'></script>`
        ).join('\n    ');
    }
    // production: async injection
    return files.map(f =>
        `var s=document.createElement('script');s.src='${section}/${f}?${updateString}';s.type='text/javascript';document.head.appendChild(s);`
    ).join('\n');
}

function getSID(req) {
    return (req.cookies && req.cookies[config.sessionCookieName]) || config.defaultSID || '';
}

function getUsername(req) {
    return (req.cookies && req.cookies['UberUser']) || config.defaultUsername || '';
}

// GET / — main app (replaces Default.aspx)
app.get('/', (req, res) => {
    loadIncludes((err, doc) => {
        if (err) return res.status(500).send('Failed to parse external_includes.xml');

        const updateString = getUpdateString();
        const noteID = req.query.noteid || '';
        const username = getUsername(req);

        const stylesheets = buildStylesheetTags(doc, 'stylesheets', updateString);
        const templateCss = buildStylesheetTags(doc, 'templates', updateString);
        const libScripts = buildScriptTags(doc, 'lib', updateString);
        const appScripts = buildScriptTags(doc, 'script', updateString);
        const modelScripts = buildScriptTags(doc, 'models', updateString);
        const displayScripts = buildScriptTags(doc, 'displays', updateString);

        res.send(`<!doctype html>
<html>
<head>
    <meta http-equiv="X-UA-Compatible" content="IE=100">
    <title>Online Web Notes - UberNote</title>
    <link rel="shortcut icon" href="../wwwimages/shared/uberlogo_16x16.png" type="image/x-icon">
    <script type="text/javascript" src="lib/modernizr.js"></script>
    ${stylesheets}
    ${templateCss}
</head>
<body class='fullapp'>

    <header id="topStatus">
        <nav>
            <span id="elementHi"></span><span id="elementUsername"></span>
            <ul>
                <li> | <a href="#" id="elementDashboard"></a></li>
                <li> | <a id="elementFeedback" href="../pages/feedback.aspx" target="_new1"></a></li>
                <li> | <a href="#" id="elementSettings"></a></li>
                <li> | <a href="#" id="elementLogout"></a></li>
            </ul>
        </nav>
        <a href="../pages/default.aspx"><img id="mainlogo" src='../wwwImages/Shared/logomainreplace.png'/></a>
        <fieldset>
            <span class="boxit">
                <input type="text" placeholder="Search" size="30" maxlength="300" class="elementSearchInput" name="searchTerm"/>
                <img src="images/searchbw24x24.png" style="position:relative; top: 5px; left:25px"/>
                <input type="button" class="elementSearchButton" value=""/>
            </span>
            &nbsp;
            <span id="MainControlStarred"><a href="#"><img alt="star" src="images/bookmark32x32.png" class="iconbutton"/><span class="elementStarredCount"></span></a></span>
            <a href="#" id="elementSearchTags"><img alt="star" src="images/tagblue32x32.png" class="iconbutton"/></a>
            <a href="#" id="elementSearchShare"><img alt="star" src="images/share32x32.png" class="iconbutton"/></a>
        </fieldset>
    </header>

    <div id="main">
        <div id="notehelper" class="right-padding" visible="false"></div>
        <nav id="catpane">
            <a href="#" id="NoteAddButton" class="button">New Note</a><br/><br/>
            <ul id="catcontrols" class="unfiled"></ul>
            <span style="padding-bottom:5px; font-size:.85em">&nbsp;</span>
            <a href="#" id="elementFoldersEdit" class="ButtonWidgetTrans">Edit Folders</a>
            <ul id="folders" class="folders"></ul>
        </nav>
        <div id="noteside" class="noteside">
            <noscript>Ubernote requires Javascript to be enabled for use.</noscript>
        </div>
    </div>

    <div id='modalDialog'></div>
    <div id="dlgLoadingScreen" class="dialog hide">
        <img src="images/ajax-loader.gif" title="loading" alt="loading"/>
        <div>Loading...</div>
    </div>
    <div id="dlgConnectionScreen" class="dialog hide">
        <img src="images/ajax-loader.gif" alt="Disconnected"/>
        <div>Disconnected....</div>
        <div>Waiting for connection</div>
    </div>
    <div id="lightbox" class="dialog hide"></div>

<script type="text/javascript">
    function InitApp() {
        Ubernote.m_bFullApp = true;
        Ubernote.m_strNoteID = '${noteID}';
        Ubernote.m_strUserName = '${username}';
        Ubernote.m_strVersion = '${config.version}';
        Ubernote.m_strUpdateString = '${updateString}';
        InitFullApp();
    }
</script>
    ${libScripts}
    ${appScripts}
    ${modelScripts}
    ${displayScripts}
</html>`);
    });
});

// GET /StandaloneEditor — standalone note editor (replaces StandaloneEditor.aspx)
app.get('/StandaloneEditor', (req, res) => {
    loadIncludes((err, doc) => {
        if (err) return res.status(500).send('Failed to parse external_includes.xml');

        const updateString = getUpdateString();
        const noteID = req.query.noteid || '';
        const sid = getSID(req);
        const username = getUsername(req);

        const stylesheets = buildStylesheetTags(doc, 'stylesheets', updateString);
        const templateCss = buildStylesheetTags(doc, 'templates', updateString);
        const libScripts = buildScriptTags(doc, 'lib', updateString);
        const appScripts = buildScriptTags(doc, 'script', updateString);
        const modelScripts = buildScriptTags(doc, 'models', updateString);
        const displayScripts = buildScriptTags(doc, 'displays', updateString);

        res.set('Cache-Control', 'no-cache, no-store');
        res.send(`<!DOCTYPE html>
<html>
<head>
    <meta http-equiv="PRAGMA" content="NO-CACHE">
    <title>UberNote Editor</title>
    <link rel="shortcut icon" href="../wwwimages/shared/uberlogo_16x16.png" type="image/x-icon">
    ${stylesheets}
    ${templateCss}
</head>
<body>
    <noscript>Ubernote requires Javascript to be enabled for use.</noscript>
    <span style="float:right; font-weight:bold; padding:5px;"><a href="/">&lt;&lt; Open UberNote</a></span>
    <div class='standaloneeditor'>
        <div id='elementNoteDisplay'></div>
        <div id='externalpage' class='hide'>external page area</div>
        <div id='notehelper' class='right-padding' visible='false'></div>
        <div id='modalDialog'></div>
        <div id="dlgLoadingScreen" class="dialog hide">
            <img src="images/ajax-loader.gif" title="loading" alt="loading"/>
            <div>Loading...</div>
        </div>
        <div id="dlgConnectionScreen" class="dialog hide">
            <img src="images/ajax-loader.gif" alt="Disconnected"/>
            <div>Disconnected....</div>
            <div>Waiting for connection</div>
        </div>
    </div>

    <script type="text/javascript">
        function InitApp() {
            Ubernote.m_strNoteID = '${noteID}';
            Ubernote.m_strSID = '${sid}';
            Ubernote.m_bStandaloneEditor = true;
            Ubernote.m_strUserName = '${username}';
            Ubernote.m_strVersion = '${config.version}';
            Ubernote.m_strUpdateString = '${updateString}';
            InitStandaloneEditorApp();
        }
    </script>
    ${libScripts}
    ${appScripts}
    ${modelScripts}
    ${displayScripts}
</html>`);
    });
});

// ClientPages — these were a separate ASP.NET project (backend screens).
// Return a minimal placeholder so iframe loads don't 404.
app.get('/clientpages/*', (req, res) => {
    const page = req.path.split('/').pop().replace('.aspx', '');
    res.send(`<!DOCTYPE html><html><body style="font-family:sans-serif;padding:20px">
<p><em>${page} — not available in standalone mode</em></p>
</body></html>`);
});

// Error page
app.get('/error', (req, res) => {
    res.status(500).send(`<!DOCTYPE html>
<html><body>
<h2>Sorry! An error has occurred.</h2>
</body></html>`);
});

// Session login page — sets the ubernoteSID cookie so the JS app can start
// The SID must be a valid 36-char UUID obtained from the backend webservice
app.use(express.urlencoded({ extended: false }));

app.get('/login', (req, res) => {
    res.send(`<!DOCTYPE html>
<html>
<head><title>UberNote - Login</title>
<style>body{font-family:sans-serif;max-width:400px;margin:80px auto}input{width:100%;padding:8px;margin:8px 0;box-sizing:border-box}button{padding:10px 20px;cursor:pointer}</style>
</head>
<body>
<h2>UberNote</h2>
<form method="POST" action="/login">
  <label>Username:</label>
  <input type="text" name="username" placeholder="your username" value="user">
  <button type="submit">Launch App</button>
</form>
</body></html>`);
});

app.post('/login', (req, res) => {
    const username = (req.body.username || 'user').trim();
    // Generate a fresh UUID session ID — the stub webservice accepts any valid UUID
    const sid = crypto.randomUUID();
    res.cookie('ubernoteSID', sid, { httpOnly: false });
    res.cookie('UberUser', username, { httpOnly: false });
    res.redirect('/');
});

// instantrelay.aspx — handles logout and session-expired redirects from the JS app
app.get('/pages/instantrelay.aspx', (req, res) => {
    const cmd = req.query.cmd || '';
    if (cmd === 'LOGOUTSESSION' || cmd === 'LOGOUTUSER') {
        res.clearCookie('ubernoteSID');
        res.clearCookie('UberUser');
    }
    res.redirect('/login');
});

app.listen(config.port, () => {
    console.log(`UberNote running at http://localhost:${config.port}`);
    console.log(`Set your session at http://localhost:${config.port}/login`);
});

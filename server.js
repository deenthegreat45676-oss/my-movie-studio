const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'movies.json');

// Optional free JSONBin.io persistence across Render free-tier restarts
const JSONBIN_API_KEY = process.env.JSONBIN_API_KEY || '';
const JSONBIN_BIN_ID = process.env.JSONBIN_BIN_ID || '';

app.use(express.json({ limit: '15mb' }));
app.use(express.static(__dirname));

const BANNED_WORDS = ['badword', 'nsfw', 'hate', 'slur', 'violence'];

function moderateMovie(movie) {
    const textToScan = [
        movie.title || '',
        movie.author || '',
        ...(Array.isArray(movie.slides)
            ? movie.slides.flatMap((s) =>
                  Array.isArray(s.elements) ? s.elements.map((e) => e.text || '') : []
              )
            : [])
    ]
        .join(' ')
        .toLowerCase();

    for (const word of BANNED_WORDS) {
        if (textToScan.includes(word)) {
            return { ok: false, reason: `Content blocked by server moderation filter.` };
        }
    }
    return { ok: true };
}

function readLocalMovies() {
    try {
        if (!fs.existsSync(DATA_FILE)) {
            fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2), 'utf8');
            return [];
        }
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        console.error('Error reading movies.json:', err);
        return [];
    }
}

function writeLocalMovies(movies) {
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(movies.slice(0, 100), null, 2), 'utf8');
    } catch (err) {
        console.error('Error writing movies.json:', err);
    }
}

async function getAllMovies() {
    if (JSONBIN_API_KEY && JSONBIN_BIN_ID) {
        try {
            const resp = await fetch(`https://api.jsonbin.io/v3/b/${JSONBIN_BIN_ID}/latest`, {
                headers: { 'X-Master-Key': JSONBIN_API_KEY }
            });
            if (resp.ok) {
                const json = await resp.json();
                if (Array.isArray(json.record)) return json.record;
            }
        } catch (err) {
            console.error('JSONBin read fallback to local:', err.message);
        }
    }
    return readLocalMovies();
}

async function saveAllMovies(movies) {
    const trimmed = movies.slice(0, 100);
    writeLocalMovies(trimmed);

    if (JSONBIN_API_KEY && JSONBIN_BIN_ID) {
        try {
            await fetch(`https://api.jsonbin.io/v3/b/${JSONBIN_BIN_ID}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Master-Key': JSONBIN_API_KEY
                },
                body: JSON.stringify(trimmed)
            });
        } catch (err) {
            console.error('JSONBin write failed:', err.message);
        }
    }
}

app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: JSONBIN_API_KEY && JSONBIN_BIN_ID ? 'jsonbin+local' : 'local' });
});

app.get('/api/movies', async (_req, res) => {
    try {
        const movies = await getAllMovies();
        res.json({ ok: true, movies });
    } catch (err) {
        res.status(500).json({ ok: false, error: 'Failed to fetch movies.' });
    }
});

app.post('/api/movies', async (req, res) => {
    try {
        const payload = req.body || {};
        const title = String(payload.title || 'Untitled Movie').trim().slice(0, 80);
        const author = String(payload.author || 'Anonymous Creator').trim().slice(0, 40);
        const slides = Array.isArray(payload.slides) ? payload.slides : [];

        if (!title) {
            return res.status(400).json({ ok: false, error: 'Movie title is required.' });
        }
        if (slides.length === 0) {
            return res.status(400).json({ ok: false, error: 'Movie must have at least one slide.' });
        }

        const mod = moderateMovie({ title, author, slides });
        if (!mod.ok) {
            return res.status(400).json({ ok: false, error: mod.reason });
        }

        const newMovie = {
            id: 'mov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
            title,
            author,
            publishedAt: new Date().toISOString(),
            slideCount: slides.length,
            slides
        };

        const movies = await getAllMovies();
        movies.unshift(newMovie);
        await saveAllMovies(movies);

        res.status(201).json({ ok: true, movie: newMovie });
    } catch (err) {
        console.error('Publish error:', err);
        res.status(500).json({ ok: false, error: 'Server failed to publish movie.' });
    }
});

app.listen(PORT, () => {
    console.log(`My Movie Flash Studio running on http://localhost:${PORT}`);
});

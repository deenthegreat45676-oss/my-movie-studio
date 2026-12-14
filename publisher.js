(function () {
    window.MovieApp = window.MovieApp || {};

    const LOCAL_FALLBACK_KEY = 'my_movie_studio_published_v1';
    const API_BASE = window.location.protocol.startsWith('http') ? '' : 'http://localhost:3000';

    function getLocalMovies() {
        try {
            const raw = localStorage.getItem(LOCAL_FALLBACK_KEY);
            const list = raw ? JSON.parse(raw) : [];
            return Array.isArray(list) ? list : [];
        } catch (_e) {
            return [];
        }
    }

    function saveLocalMovie(movie) {
        try {
            const list = getLocalMovies();
            list.unshift(movie);
            localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(list.slice(0, 30)));
        } catch (_e) {
            // Ignore local quota issues
        }
    }

    async function publishMovie(movieData) {
        const payload = {
            title: (movieData && movieData.title) || 'Untitled Movie',
            author: (movieData && movieData.author) || 'Creator',
            slides: JSON.parse(JSON.stringify((movieData && movieData.slides) || []))
        };

        try {
            const response = await fetch(`${API_BASE}/api/movies`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            const result = await response.json();
            if (!response.ok || !result.ok) {
                throw new Error(result.error || 'Server rejected movie.');
            }
            return { ok: true, source: 'server', movie: result.movie };
        } catch (err) {
            const isNetworkError =
                err.name === 'TypeError' ||
                String(err.message || '').toLowerCase().includes('fetch') ||
                window.location.protocol === 'file:';

            if (!isNetworkError) {
                return { ok: false, error: err.message || 'Publish failed.' };
            }

            const offlineMovie = {
                id: 'local_' + Date.now(),
                title: payload.title,
                author: payload.author,
                publishedAt: new Date().toISOString(),
                slideCount: payload.slides.length,
                slides: payload.slides
            };
            saveLocalMovie(offlineMovie);
            return {
                ok: true,
                source: 'local-fallback',
                movie: offlineMovie,
                warning: 'Server unreachable; saved locally in browser.'
            };
        }
    }

    async function fetchPublishedMovies() {
        try {
            const response = await fetch(`${API_BASE}/api/movies`);
            const result = await response.json();
            if (response.ok && result.ok && Array.isArray(result.movies)) {
                return { ok: true, source: 'server', movies: result.movies };
            }
        } catch (_err) {
            // Fall through to localStorage fallback
        }
        return { ok: true, source: 'local-fallback', movies: getLocalMovies() };
    }

    window.MovieApp.Publisher = {
        publishMovie,
        fetchPublishedMovies,
        getPublishedMovies: getLocalMovies
    };
})();

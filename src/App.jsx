
import React, { useEffect, useRef, useState } from "react";
import "./App.css";

const CATEGORIES = [
  ["all", "All Videos"],
  ["tamil", "Tamil"],
  ["hindi", "Hindi"],
  ["malayalam", "Malayalam"],
  ["english", "English"],
  ["album", "Album"],
  ["arabic", "Arabic"]
];

const isValidId = id =>
  typeof id === "string" &&
  /^[a-zA-Z0-9_-]{11}$/.test(id);

function extractYouTubeId(url) {
  try {
    const parsed = new URL(url.trim());
    const hostname = parsed.hostname.toLowerCase();

    if (hostname === "youtu.be" || hostname.endsWith(".youtu.be")) {
      return parsed.pathname.split("/").filter(Boolean)[0] || "";
    }

    if (
      hostname === "youtube.com" ||
      hostname.endsWith(".youtube.com") ||
      hostname === "youtube-nocookie.com" ||
      hostname.endsWith(".youtube-nocookie.com")
    ) {
      if (parsed.searchParams.get("v")) {
        return parsed.searchParams.get("v");
      }

      const parts = parsed.pathname.split("/").filter(Boolean);

      if (["embed", "shorts", "live"].includes(parts[0])) {
        return parts[1] || "";
      }
    }
  } catch {
    return "";
  }

  return "";
}

// Remove duplicate YouTube IDs
function getUniqueSongs(list) {
  const unique = [];
  const seen = new Set();

  list.forEach(song => {
    if (!song || !song.title) return;

    const id = String(song.id || "").trim();

    if (id) {
      const normalizedId = id.toLowerCase();

      if (seen.has(normalizedId)) return;

      seen.add(normalizedId);
    }

    unique.push({
      ...song,
      id
    });
  });

  return unique;
}

export default function App() {
  const [songs, setSongs] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);

  const [activeCategory, setActiveCategory] = useState("all");
  const [searchText, setSearchText] = useState("");

  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [newCategory, setNewCategory] = useState("tamil");

  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  const playerRef = useRef(null);
  const playerContainerRef = useRef(null);

  const apiReadyRef = useRef(false);
  const currentIndexRef = useRef(-1);
  const songsRef = useRef([]);
  const loadingRef = useRef(false);

  // Update song list
  function updateSongs(updatedSongs) {
    songsRef.current = updatedSongs;
    setSongs(updatedSongs);
  }

  // Load songs from JSON and localStorage
  useEffect(() => {
    async function loadSongs() {
      try {
        const response = await fetch("/songs.json");

        if (!response.ok) {
          throw new Error("Unable to load songs.json");
        }

        const jsonSongs = await response.json();

        const savedSongs = JSON.parse(
          localStorage.getItem("vibex-added-songs") || "[]"
        );

        // Newly added songs appear first
        const combined = getUniqueSongs([
          ...savedSongs,
          ...jsonSongs
        ]);

        updateSongs(combined);

      } catch (error) {
        console.error(error);
        setStatus("Unable to load songs. Check public/songs.json.");
      }
    }

    loadSongs();
  }, []);

  // Keep current index updated
  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  // Load YouTube IFrame API
  useEffect(() => {
    document.title = "VIBEX | Music Player";

    function createPlayer() {
      if (!window.YT || !window.YT.Player) return;

      apiReadyRef.current = true;

      const index = currentIndexRef.current;

      if (index >= 0 && songsRef.current[index]) {
        loadSong(index);
      }
    }

    const previousCallback = window.onYouTubeIframeAPIReady;

    if (window.YT && window.YT.Player) {
      createPlayer();
    } else {
      window.onYouTubeIframeAPIReady = () => {
        previousCallback?.();
        createPlayer();
      };

      if (
        !document.querySelector(
          'script[src="https://www.youtube.com/iframe_api"]'
        )
      ) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        document.body.appendChild(script);
      }
    }

    return () => {
      if (!window.YT || !window.YT.Player) {
        window.onYouTubeIframeAPIReady = previousCallback || null;
      }

      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
    };
  }, []);

  // Play selected song
  function loadSong(index) {
    const song = songsRef.current[index];

    if (!song) return;

    if (!isValidId(song.id)) {
      setStatus("Invalid YouTube video ID.");
      return;
    }

    currentIndexRef.current = index;
    setCurrentIndex(index);
    setStatus("");

    if (!apiReadyRef.current) {
      setStatus("YouTube player is loading. Please wait.");
      return;
    }

    if (playerRef.current) {
      playerRef.current.loadVideoById(song.id);
      return;
    }

    if (!playerContainerRef.current) return;

    playerRef.current = new window.YT.Player(
      playerContainerRef.current,
      {
        width: "100%",
        height: "100%",
        videoId: song.id,

        playerVars: {
          autoplay: 1,
          rel: 0,
          playsinline: 1
        },

        events: {
          onReady: event => {
            event.target.playVideo();
          },

          onStateChange: event => {
            if (event.data === window.YT.PlayerState.ENDED) {
              playNext(1);
            }
          },

          onError: () => {
            setStatus("This YouTube video is unavailable.");
          }
        }
      }
    );
  }

  function playSong(index) {
    loadSong(index);
  }

  // Previous and Next
  function playNext(direction) {
    const list = songsRef.current;

    if (!list.length) return;

    let index = currentIndexRef.current;

    for (let i = 0; i < list.length; i++) {
      index = (index + direction + list.length) % list.length;

      if (isValidId(list[index].id)) {
        playSong(index);
        return;
      }
    }

    setStatus("No valid videos available.");
  }

  // Add YouTube song
  async function addYouTubeSong(event) {
    event.preventDefault();

    if (loadingRef.current) return;

    const videoId = extractYouTubeId(youtubeUrl);

    if (!videoId || !isValidId(videoId)) {
      setStatus("Please paste a valid YouTube video link.");
      return;
    }

    // Duplicate checking
    const duplicate = songsRef.current.some(
      song =>
        String(song.id || "").toLowerCase() ===
        videoId.toLowerCase()
    );

    if (duplicate) {
      setStatus("This song is already in your playlist!");
      return;
    }

    loadingRef.current = true;
    setLoading(true);
    setStatus("Fetching video information...");

    try {
      const videoUrl =
        `https://www.youtube.com/watch?v=${videoId}`;

      const response = await fetch(
        `https://noembed.com/embed?url=${encodeURIComponent(videoUrl)}`
      );

      if (!response.ok) {
        throw new Error("Metadata request failed");
      }

      const data = await response.json();

      if (!data.title) {
        throw new Error("Video information not available");
      }

      // Check duplicate again
      const exists = songsRef.current.some(
        song =>
          String(song.id || "").toLowerCase() ===
          videoId.toLowerCase()
      );

      if (exists) {
        setStatus("This song is already in your playlist!");
        return;
      }

      const newSong = {
        id: videoId,
        title: data.title,
        description: `By ${data.author_name || "YouTube creator"}`,
        category: newCategory
      };

      // Add new song at FIRST position
      const updatedSongs = getUniqueSongs([
        newSong,
        ...songsRef.current
      ]);

      updateSongs(updatedSongs);

      // Save to localStorage
      const existingAdded = JSON.parse(
        localStorage.getItem("vibex-added-songs") || "[]"
      );

      const updatedAdded = [
        newSong,
        ...existingAdded.filter(
          song =>
            String(song.id || "").toLowerCase() !==
            videoId.toLowerCase()
        )
      ];

      localStorage.setItem(
        "vibex-added-songs",
        JSON.stringify(updatedAdded)
      );

      // Reset search and category
      setYoutubeUrl("");
      setActiveCategory("all");
      setSearchText("");

      setStatus("Song added successfully!");

      // Play newly added song
      currentIndexRef.current = 0;
      setCurrentIndex(0);

      if (apiReadyRef.current) {
        loadSong(0);
      }

    } catch (error) {
      console.error(error);

      setStatus(
        "Unable to fetch video details. Check the link or try again."
      );

    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  // Search and category filtering
  const filteredSongs = songs
    .map((song, index) => ({
      ...song,
      index
    }))
    .filter(song => {
      const categoryMatch =
        activeCategory === "all" ||
        song.category === activeCategory;

      const searchMatch =
        `${song.title} ${song.description || ""}`
          .toLowerCase()
          .includes(searchText.toLowerCase().trim());

      return categoryMatch && searchMatch;
    });

  const currentSong =
    currentIndex >= 0 ? songs[currentIndex] : null;

  return (
    <>
      {/* HEADER */}
      <header
        className="site-header"
        style={{
          width: "100%",
          height: "76px",
          backgroundColor: "#ffffff",
          display: "flex",
          alignItems: "center",
          boxShadow: "0 3px 12px rgba(0,0,0,0.06)",
          position: "relative",
          zIndex: 10
        }}
      >
        <div
          className="header-container"
          style={{
            width: "100%",
            maxWidth: "1540px",
            margin: "0 auto",
            padding: "0 20px",
            display: "flex",
            alignItems: "center",
            boxSizing: "border-box"
          }}
        >
          <a
            href="/"
            style={{
              color: "#dc4057",
              fontSize: "34px",
              fontWeight: 800,
              letterSpacing: "2px",
              textDecoration: "none",
              lineHeight: 1,
              fontFamily: "Arial, sans-serif"
            }}
          >
            VIBEX
          </a>
        </div>
      </header>

      <main className="video-section">
        <div className="video-container">

          {/* HEADING */}
          <div className="video-heading">
            <h1>
              VIBEX <span>Music</span>
            </h1>

            <p>Pick a song and enjoy listening.</p>
            <p>Developed by Ashik</p>
          </div>

          {/* ADD SONG SECTION */}
          <section className="add-song-section">
            <h2>Add YouTube Song</h2>

            <form onSubmit={addYouTubeSong}>
              <input
                type="url"
                placeholder="Paste YouTube video link here..."
                value={youtubeUrl}
                onChange={event =>
                  setYoutubeUrl(event.target.value)
                }
                required
              />

              <select
                value={newCategory}
                onChange={event =>
                  setNewCategory(event.target.value)
                }
              >
                <option value="tamil">Tamil</option>
                <option value="hindi">Hindi</option>
                <option value="malayalam">Malayalam</option>
                <option value="english">English</option>
                <option value="album">Album</option>
                <option value="arabic">Arabic</option>
              </select>

              <button type="submit" disabled={loading}>
                {loading ? "Fetching..." : "Add Song"}
              </button>
            </form>

            <p className="add-song-status" role="status">
              {status}
            </p>
          </section>

          {/* MAIN PLAYER */}
          <section className="main-video">
            <div id="playerWrapper">
              <div
                id="player"
                ref={playerContainerRef}
                className="player-placeholder"
              >
                Select a song to start
              </div>
            </div>

            <div className="video-info">
              <h2>
                {currentSong?.title || "Welcome to VIBEX"}
              </h2>

              <p>
                {currentSong?.description ||
                  "Choose a song from the list below."}
              </p>
            </div>
          </section>

          {/* SONG SEARCH */}
          <div className="gallery-header">
            <h2>Our Songs ({filteredSongs.length})</h2>

            <input
              type="search"
              placeholder="Search songs..."
              value={searchText}
              onChange={event =>
                setSearchText(event.target.value)
              }
            />
          </div>

          {/* CATEGORIES */}
          <div className="categories">
            {CATEGORIES.map(([value, label]) => (
              <button
                key={value}
                className={`category-btn ${
                  activeCategory === value ? "active" : ""
                }`}
                onClick={() => setActiveCategory(value)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* SONG GRID */}
          <div className="video-grid">
            {filteredSongs.map(song => (
              <article
                key={`${song.id}-${song.index}`}
                className={`video-card ${
                  currentIndex === song.index ? "playing" : ""
                }`}
                onClick={() => playSong(song.index)}
              >
                <div className="thumbnail">
                  {isValidId(song.id) ? (
                    <img
                      src={`https://img.youtube.com/vi/${song.id}/hqdefault.jpg`}
                      alt={song.title}
                      loading="lazy"
                    />
                  ) : (
                    <span>▶ Play song</span>
                  )}

                  <span className="thumbnail-play">▶</span>
                </div>

                <div className="video-details">
                  <h3>{song.title}</h3>
                  <p>{song.description}</p>
                </div>
              </article>
            ))}
          </div>

          {filteredSongs.length === 0 && (
            <div className="no-results">
              No songs found.
            </div>
          )}

          {/* NAVIGATION */}
          <div className="video-navigation">
            <button onClick={() => playNext(-1)}>
              Previous
            </button>

            <button onClick={() => playNext(1)}>
              Next
            </button>
          </div>

        </div>
      </main>

      {/* FOOTER */}
      <footer className="site-footer">
        © {new Date().getFullYear()} VIBEX.
        All Rights Reserved by Ashi.
      </footer>
    </>
  );
}

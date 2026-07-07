import {
    auth,
    db,
    onAuthStateChanged,
    signOut,
    collection,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    query,
    where,
    orderBy,
    onSnapshot,
    serverTimestamp,
} from './firebase.js';

let currentUser = null;
let unsubscribeNotes = null;

// Auth guard: bounce to sign-in if not logged in; otherwise start listening.
onAuthStateChanged(auth, (user) => {
    if (!user) {
        window.location.href = 'auth.html';
        return;
    }
    currentUser = user;

    const applyUserToUI = () => {
        document.querySelector('.account-name').textContent = user.displayName || 'Your account';
        document.querySelector('.account-email').textContent = user.email || '';
        document.querySelector('.account-avatar').textContent =
            (user.displayName || user.email || '?').charAt(0).toUpperCase();

        if (typeof window.startNotesListener === 'function') {
            window.startNotesListener();
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyUserToUI);
    } else {
        applyUserToUI();
    }
});

document.addEventListener('DOMContentLoaded', () => {
    const prefersReducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
    ).matches;

    /* ---------------------------------------------------------
       STATE
       `notes` is kept in sync with Firestore in real time via
       startNotesListener() below — never mutated locally except
       by the onSnapshot callback.
       --------------------------------------------------------- */
    let notes = [];

    let activeFilter = 'all';
    let searchQuery = '';
    let composerTag = 'Reminder';
    let pendingDeleteId = null;

    /* ---------------------------------------------------------
       ELEMENT REFS
       --------------------------------------------------------- */
    const notesGrid = document.getElementById('notesGrid');
    const emptyState = document.getElementById('emptyState');
    const dashTitle = document.getElementById('dashTitle');
    const dashSub = document.getElementById('dashSub');
    const searchInput = document.getElementById('searchInput');
    const emptyClearBtn = document.getElementById('emptyClearBtn');

    const sidebarItems = document.querySelectorAll('.sidebar-item');
    const countAll = document.getElementById('countAll');
    const countReminder = document.getElementById('countReminder');
    const countTodo = document.getElementById('countTodo');
    const countIdea = document.getElementById('countIdea');

    const composer = document.getElementById('composer');
    const composerCollapsed = document.getElementById('composerCollapsed');
    const composerForm = document.getElementById('composerForm');
    const composerTitleInput = document.getElementById('composerTitleInput');
    const composerBodyInput = document.getElementById('composerBodyInput');
    const composerTags = document.getElementById('composerTags');
    const composerCancel = document.getElementById('composerCancel');

    const sidebar = document.getElementById('sidebar');
    const sidebarOverlay = document.getElementById('sidebarOverlay');
    const menuToggle = document.getElementById('menuToggle');
    const sidebarClose = document.getElementById('sidebarClose');

    const deleteModal = document.getElementById('deleteModal');
    const deleteCancel = document.getElementById('deleteCancel');
    const deleteConfirm = document.getElementById('deleteConfirm');

    const toast = document.getElementById('toast');

    const TAG_CLASS = {
        Reminder: 'note-tag--amber',
        Todo: 'note-tag--slate',
        Idea: 'note-tag--sage',
    };

    /* ---------------------------------------------------------
       HELPERS
       --------------------------------------------------------- */
    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function highlight(text, query) {
        if (!query) return escapeHtml(text);
        const escaped = escapeHtml(text);
        const escapedQuery = escapeHtml(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return escaped.replace(new RegExp(`(${escapedQuery})`, 'ig'), '<mark>$1</mark>');
    }

    function timeAgo(ts) {
        // Firestore Timestamp -> ms; falls back to raw ms (e.g. optimistic local value)
        const millis = ts && typeof ts.toMillis === 'function' ? ts.toMillis() : ts;
        if (!millis) return 'Just now';
        const diff = Date.now() - millis;
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return 'Just now';
        if (mins < 60) return `${mins}m ago`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h ago`;
        const days = Math.floor(hrs / 24);
        if (days === 1) return 'Yesterday';
        if (days < 7) return `${days}d ago`;
        return new Date(millis).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    }

    function showToast(message) {
        toast.textContent = message;
        toast.classList.add('is-visible');
        clearTimeout(showToast._t);
        showToast._t = setTimeout(() => toast.classList.remove('is-visible'), 2200);
    }

    /* ---------------------------------------------------------
       RENDER
       --------------------------------------------------------- */
    function toMillis(ts) {
        return ts && typeof ts.toMillis === 'function' ? ts.toMillis() : ts || 0;
    }

    function getFilteredNotes() {
        return notes
            .filter((n) => activeFilter === 'all' || n.tag === activeFilter)
            .filter((n) => {
                if (!searchQuery) return true;
                const q = searchQuery.toLowerCase();
                return (
                    n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q)
                );
            })
            .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    }

    function updateCounts() {
        countAll.textContent = notes.length;
        countReminder.textContent = notes.filter((n) => n.tag === 'Reminder').length;
        countTodo.textContent = notes.filter((n) => n.tag === 'Todo').length;
        countIdea.textContent = notes.filter((n) => n.tag === 'Idea').length;
    }

    function updateHeader() {
        const labels = {
            all: ['All notes', "Everything you've jotted down, newest first."],
            Reminder: ['Reminders', 'Things you asked Jotter to keep front of mind.'],
            Todo: ['Todos', 'Tasks you\u2019ve noted for later.'],
            Idea: ['Ideas', 'Sparks worth coming back to.'],
        };
        const [title, sub] = labels[activeFilter] || labels.all;
        dashTitle.textContent = title;
        dashSub.textContent = sub;
    }

    function buildNoteCard(note) {
        const el = document.createElement('article');
        el.className = 'note-item';
        el.dataset.id = note.id;

        el.innerHTML = `
      <div class="note-item-head">
        <span class="note-tag ${TAG_CLASS[note.tag]}">${note.tag}</span>
        <div class="note-item-actions">
          <button type="button" class="note-action-btn" data-action="edit" aria-label="Edit note">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none"><path d="M11.3 2.3a1.7 1.7 0 012.4 2.4L5.5 12.9l-3 .8.8-3 8-8.4z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>
          </button>
          <button type="button" class="note-action-btn is-danger" data-action="delete" aria-label="Delete note">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none"><path d="M3 4.5h10M6.5 4.5v-1a1 1 0 011-1h1a1 1 0 011 1v1M4.5 4.5l.6 8a1 1 0 001 .9h3.8a1 1 0 001-.9l.6-8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
      </div>

      ${note.title ? `<h3 class="note-item-title">${highlight(note.title, searchQuery)}</h3>` : ''}
      <input type="text" class="note-edit-title" value="${escapeHtml(note.title)}" placeholder="Title (optional)" />

      <p class="note-item-body">${highlight(note.body, searchQuery)}</p>
      <textarea class="note-edit-body" rows="3">${escapeHtml(note.body)}</textarea>

      <div class="note-edit-actions">
        <button type="button" class="btn-ghost-sm" data-action="cancel-edit">Cancel</button>
        <button type="button" class="btn-primary btn-sm" data-action="save-edit">Save</button>
      </div>

      <div class="note-item-foot">
        <span class="note-item-time">${timeAgo(note.createdAt)}</span>
      </div>
    `;

        return el;
    }

    function render({ animate = false } = {}) {
        const filtered = getFilteredNotes();

        notesGrid.innerHTML = '';
        updateCounts();
        updateHeader();

        if (filtered.length === 0) {
            emptyState.hidden = false;
            notesGrid.hidden = true;
            return;
        }

        emptyState.hidden = true;
        notesGrid.hidden = false;

        const fragment = document.createDocumentFragment();
        filtered.forEach((note) => fragment.appendChild(buildNoteCard(note)));
        notesGrid.appendChild(fragment);

        if (animate && window.gsap && !prefersReducedMotion) {
            gsap.from(notesGrid.children, {
                opacity: 0,
                y: 16,
                duration: 0.45,
                stagger: 0.05,
                ease: 'power2.out',
            });
        }
    }

    /* ---------------------------------------------------------
       FIRESTORE: real-time listener, scoped to current user
       --------------------------------------------------------- */
    window.startNotesListener = function startNotesListener() {
        if (unsubscribeNotes) unsubscribeNotes(); // avoid duplicate listeners

        const notesQuery = query(
            collection(db, 'notes'),
            where('userId', '==', currentUser.uid),
            orderBy('createdAt', 'desc')
        );

        unsubscribeNotes = onSnapshot(
            notesQuery,
            (snapshot) => {
                notes = snapshot.docs.map((docSnap) => ({
                    id: docSnap.id,
                    ...docSnap.data(),
                }));
                render({ animate: true });
            },
            (err) => {
                console.error('Notes listener error:', err);
                showToast('Couldn\u2019t load notes. Check your connection.');
            }
        );
    };

    /* ---------------------------------------------------------
       SIDEBAR: filter switching
       --------------------------------------------------------- */
    sidebarItems.forEach((item) => {
        item.addEventListener('click', () => {
            sidebarItems.forEach((i) => i.classList.remove('is-active'));
            item.classList.add('is-active');
            activeFilter = item.dataset.filter;
            render({ animate: true });
            closeSidebarOnMobile();
        });
    });

    /* ---------------------------------------------------------
       SEARCH
       --------------------------------------------------------- */
    let searchDebounce;
    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchDebounce);
        searchDebounce = setTimeout(() => {
            searchQuery = e.target.value.trim();
            render({ animate: true });
        }, 120);
    });

    emptyClearBtn.addEventListener('click', () => {
        searchQuery = '';
        searchInput.value = '';
        sidebarItems.forEach((i) => i.classList.remove('is-active'));
        document.querySelector('[data-filter="all"]').classList.add('is-active');
        activeFilter = 'all';
        render({ animate: true });
    });

    /* ---------------------------------------------------------
       COMPOSER: expand / collapse / tag pick / submit
       --------------------------------------------------------- */
    composerCollapsed.addEventListener('click', () => {
        composer.classList.add('is-expanded');
        composerBodyInput.focus();
    });

    composerCancel.addEventListener('click', () => collapseComposer());

    function collapseComposer() {
        composer.classList.remove('is-expanded');
        composerForm.reset();
        composerTags.querySelectorAll('.tag-pick').forEach((b) => b.classList.remove('is-active'));
        composerTags.querySelector('[data-tag="Reminder"]').classList.add('is-active');
        composerTag = 'Reminder';
    }

    composerTags.querySelectorAll('.tag-pick').forEach((btn) => {
        btn.addEventListener('click', () => {
            composerTags.querySelectorAll('.tag-pick').forEach((b) => b.classList.remove('is-active'));
            btn.classList.add('is-active');
            composerTag = btn.dataset.tag;
        });
    });

    composerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = composerBodyInput.value.trim();
        if (!body) return;

        const saveBtn = composerForm.querySelector('button[type="submit"]');
        saveBtn.disabled = true;

        try {
            await addDoc(collection(db, 'notes'), {
                userId: currentUser.uid,
                title: composerTitleInput.value.trim(),
                body,
                tag: composerTag,
                createdAt: serverTimestamp(),
            });
            // onSnapshot listener re-renders automatically once Firestore confirms the write.
            collapseComposer();
            activeFilter = 'all';
            sidebarItems.forEach((i) => i.classList.remove('is-active'));
            document.querySelector('[data-filter="all"]').classList.add('is-active');
            showToast('Note saved');
        } catch (err) {
            console.error('Failed to save note:', err);
            showToast('Couldn\u2019t save that note. Try again.');
        } finally {
            saveBtn.disabled = false;
        }
    });

    /* ---------------------------------------------------------
       NOTE CARD ACTIONS: edit / delete (event delegation)
       --------------------------------------------------------- */
    notesGrid.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const card = btn.closest('.note-item');
        const id = card.dataset.id;
        const action = btn.dataset.action;

        if (action === 'edit') {
            card.classList.add('is-editing');
            card.querySelector('.note-edit-body').focus();
        }

        if (action === 'cancel-edit') {
            card.classList.remove('is-editing');
        }

        if (action === 'save-edit') {
            const newTitle = card.querySelector('.note-edit-title').value.trim();
            const newBody = card.querySelector('.note-edit-body').value.trim();
            if (!newBody) return;

            btn.disabled = true;
            try {
                await updateDoc(doc(db, 'notes', id), {
                    title: newTitle,
                    body: newBody,
                });
                // onSnapshot re-renders with the confirmed data.
                showToast('Note updated');
            } catch (err) {
                console.error('Failed to update note:', err);
                showToast('Couldn\u2019t update that note. Try again.');
            } finally {
                btn.disabled = false;
            }
        }

        if (action === 'delete') {
            pendingDeleteId = id;
            deleteModal.hidden = false;
        }
    });

    /* ---------------------------------------------------------
       DELETE CONFIRMATION MODAL
       --------------------------------------------------------- */
    function closeDeleteModal() {
        deleteModal.hidden = true;
        pendingDeleteId = null;
    }

    deleteCancel.addEventListener('click', closeDeleteModal);
    deleteModal.addEventListener('click', (e) => {
        if (e.target === deleteModal) closeDeleteModal();
    });

    deleteConfirm.addEventListener('click', async () => {
        if (!pendingDeleteId) return;
        const idToDelete = pendingDeleteId;
        closeDeleteModal();

        try {
            await deleteDoc(doc(db, 'notes', idToDelete));
            // onSnapshot re-renders once the deletion is confirmed.
            showToast('Note deleted');
        } catch (err) {
            console.error('Failed to delete note:', err);
            showToast('Couldn\u2019t delete that note. Try again.');
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !deleteModal.hidden) closeDeleteModal();
    });

    const accountSignoutBtn = document.querySelector('.account-signout');
    accountSignoutBtn.addEventListener('click', async () => {
        try {
            if (unsubscribeNotes) unsubscribeNotes();
            await signOut(auth);
            window.location.href = 'auth.html';
        } catch (err) {
            console.error('Sign out failed:', err);
            showToast('Couldn\u2019t sign out. Try again.');
        }
    });

    /* ---------------------------------------------------------
       MOBILE SIDEBAR
       --------------------------------------------------------- */
    function openSidebar() {
        sidebar.classList.add('is-open');
        sidebarOverlay.classList.add('is-visible');
    }
    function closeSidebar() {
        sidebar.classList.remove('is-open');
        sidebarOverlay.classList.remove('is-visible');
    }
    function closeSidebarOnMobile() {
        if (window.innerWidth < 960) closeSidebar();
    }

    menuToggle.addEventListener('click', openSidebar);
    sidebarClose.addEventListener('click', closeSidebar);
    sidebarOverlay.addEventListener('click', closeSidebar);

    /* ---------------------------------------------------------
       INITIAL STATE + LOAD ANIMATION
       (First real render happens when the Firestore listener
       delivers data — see startNotesListener above.)
       --------------------------------------------------------- */
    dashSub.textContent = 'Loading your notes…';

    if (window.gsap && !prefersReducedMotion) {
        gsap.from('.dash-sidebar', { x: -20, opacity: 0, duration: 0.5, ease: 'power2.out' });
        gsap.from(['.dash-header', '.composer'], {
            y: 16,
            opacity: 0,
            duration: 0.5,
            stagger: 0.08,
            ease: 'power2.out',
            delay: 0.1,
        });
        gsap.from('.notes-grid .note-item', {
            y: 20,
            opacity: 0,
            duration: 0.5,
            stagger: 0.06,
            ease: 'power2.out',
            delay: 0.25,
        });
    }
});
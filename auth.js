import {
    auth,
    googleProvider,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signInWithPopup,
    updateProfile,
} from './firebase.js';

document.addEventListener('DOMContentLoaded', () => {
    const prefersReducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
    ).matches;

    /* ---------- Load-in animation ---------- */
    if (window.gsap && !prefersReducedMotion) {
        const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

        tl.from('.auth-brand', { opacity: 0, y: -12, duration: 0.5 })
            .from(
                '.auth-note-card',
                { opacity: 0, y: 24, rotate: -8, duration: 0.7, ease: 'back.out(1.4)' },
                '-=0.2'
            )
            .from('.auth-side-quote', { opacity: 0, y: 12, duration: 0.5 }, '-=0.3')
            .from('.auth-back-link', { opacity: 0, duration: 0.4 }, '-=0.3')
            .from(
                ['.auth-toggle', '.auth-form-head', '.field', '.btn-primary', '.auth-divider', '.btn-oauth', '.auth-switch-line'],
                { opacity: 0, y: 16, duration: 0.5, stagger: 0.06 },
                '-=0.5'
            );
    }

    /* ---------- Tab switching (sign in / sign up) ---------- */
    const tabSignIn = document.getElementById('tabSignIn');
    const tabSignUp = document.getElementById('tabSignUp');
    const formSignIn = document.getElementById('formSignIn');
    const formSignUp = document.getElementById('formSignUp');
    const thumb = document.getElementById('toggleThumb');

    function activate(target) {
        const goingToSignUp = target === 'signup';

        tabSignIn.classList.toggle('is-active', !goingToSignUp);
        tabSignUp.classList.toggle('is-active', goingToSignUp);
        tabSignIn.setAttribute('aria-selected', String(!goingToSignUp));
        tabSignUp.setAttribute('aria-selected', String(goingToSignUp));
        thumb.classList.toggle('is-right', goingToSignUp);

        const showForm = goingToSignUp ? formSignUp : formSignIn;
        const hideForm = goingToSignUp ? formSignIn : formSignUp;

        if (window.gsap && !prefersReducedMotion) {
            gsap.fromTo(
                showForm,
                { opacity: 0, y: 10 },
                {
                    opacity: 1,
                    y: 0,
                    duration: 0.35,
                    ease: 'power2.out',
                    onStart: () => {
                        hideForm.classList.remove('is-active');
                        showForm.classList.add('is-active');
                    },
                }
            );
        } else {
            hideForm.classList.remove('is-active');
            showForm.classList.add('is-active');
        }
    }

    tabSignIn.addEventListener('click', () => activate('signin'));
    tabSignUp.addEventListener('click', () => activate('signup'));

    document.querySelectorAll('[data-switch]').forEach((btn) => {
        btn.addEventListener('click', () => activate(btn.dataset.switch));
    });

    /* ---------- Password visibility toggle ---------- */
    document.querySelectorAll('.field-toggle-visibility').forEach((btn) => {
        btn.addEventListener('click', () => {
            const targetId = btn.dataset.toggleFor;
            const input = document.getElementById(targetId) || btn.closest('.field-password').querySelector('input');
            const isPassword = input.type === 'password';
            input.type = isPassword ? 'text' : 'password';
            btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
            btn.style.color = isPassword ? '#14171F' : '';
        });
    });

    /* ---------- Password strength meter ---------- */
    const signupPassword = document.getElementById('signupPassword');
    const strengthMeter = document.getElementById('strengthMeter');

    if (signupPassword && strengthMeter) {
        signupPassword.addEventListener('input', () => {
            const val = signupPassword.value;
            let score = 0;

            if (val.length >= 8) score++;
            if (/[A-Z]/.test(val) && /[0-9]/.test(val)) score++;
            if (/[^A-Za-z0-9]/.test(val) && val.length >= 10) score++;

            strengthMeter.classList.remove('is-weak', 'is-medium', 'is-strong');

            if (val.length === 0) return;
            if (score <= 1) strengthMeter.classList.add('is-weak');
            else if (score === 2) strengthMeter.classList.add('is-medium');
            else strengthMeter.classList.add('is-strong');
        });
    }

    /* ---------- Real Firebase auth ---------- */
    const signInError = document.getElementById('signInError');
    const signUpError = document.getElementById('signUpError');
    const signInSubmit = document.getElementById('signInSubmit');
    const signUpSubmit = document.getElementById('signUpSubmit');
    const googleBtn = document.getElementById('googleSignIn');

    function friendlyError(code) {
        const map = {
            'auth/invalid-email': 'That email address doesn\u2019t look right.',
            'auth/user-not-found': 'No account found with that email.',
            'auth/wrong-password': 'Incorrect password. Try again.',
            'auth/invalid-credential': 'Email or password is incorrect.',
            'auth/email-already-in-use': 'An account already exists with that email.',
            'auth/weak-password': 'Password should be at least 8 characters.',
            'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
            'auth/network-request-failed': 'Network error. Check your connection and try again.',
        };
        return map[code] || 'Something went wrong. Please try again.';
    }

    function setLoading(button, loading) {
        button.classList.toggle('is-loading', loading);
    }

    function showError(el, message) {
        el.textContent = message;
        el.hidden = false;
    }

    function hideError(el) {
        el.hidden = true;
    }

    formSignIn.addEventListener('submit', async (e) => {
        e.preventDefault();
        hideError(signInError);

        const email = formSignIn.email.value.trim();
        const password = formSignIn.password.value;

        setLoading(signInSubmit, true);
        try {
            await signInWithEmailAndPassword(auth, email, password);
            window.location.href = 'dashboard.html';
        } catch (err) {
            showError(signInError, friendlyError(err.code));
        } finally {
            setLoading(signInSubmit, false);
        }
    });

    formSignUp.addEventListener('submit', async (e) => {
        e.preventDefault();
        hideError(signUpError);

        const name = formSignUp.name.value.trim();
        const email = formSignUp.email.value.trim();
        const password = formSignUp.password.value;

        setLoading(signUpSubmit, true);
        try {
            const cred = await createUserWithEmailAndPassword(auth, email, password);
            if (name) {
                await updateProfile(cred.user, { displayName: name });
            }
            window.location.href = 'dashboard.html';
        } catch (err) {
            showError(signUpError, friendlyError(err.code));
        } finally {
            setLoading(signUpSubmit, false);
        }
    });

    googleBtn.addEventListener('click', async () => {
        hideError(signInError);
        try {
            await signInWithPopup(auth, googleProvider);
            window.location.href = 'dashboard.html';
        } catch (err) {
            showError(signInError, friendlyError(err.code));
        }
    });
});
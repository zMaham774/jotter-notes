document.addEventListener('DOMContentLoaded', () => {
    const prefersReducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
    ).matches;

    if (prefersReducedMotion) return;

    /* ---------- Hero load sequence ---------- */
    const tl = gsap.timeline({
        defaults: { ease: 'power3.out' },
    });

    // Header fades/drops in first
    tl.from('.site-header', {
        y: -20,
        opacity: 0,
        duration: 0.6,
    });

    // Text block reveals, staggered
    tl.from(
        '[data-reveal]',
        {
            y: 24,
            opacity: 0,
            duration: 0.8,
            stagger: 0.08,
        },
        '-=0.3'
    );

    // Card stack settles into place — back to front
    tl.from(
        '.note-card--back',
        {
            x: -60,
            y: -20,
            rotate: -25,
            opacity: 0,
            duration: 0.9,
            ease: 'back.out(1.4)',
        },
        '-=0.7'
    )
        .from(
            '.note-card--mid',
            {
                x: 50,
                y: -15,
                rotate: 20,
                opacity: 0,
                duration: 0.9,
                ease: 'back.out(1.4)',
            },
            '-=0.75'
        )
        .from(
            '.note-card--front',
            {
                y: 40,
                opacity: 0,
                scale: 0.92,
                duration: 0.9,
                ease: 'back.out(1.5)',
            },
            '-=0.7'
        );

    /* ---------- Card stack hover micro-interaction ---------- */
    const cardStack = document.getElementById('cardStack');

    if (cardStack) {
        const front = cardStack.querySelector('.note-card--front');
        const mid = cardStack.querySelector('.note-card--mid');
        const back = cardStack.querySelector('.note-card--back');

        cardStack.addEventListener('mouseenter', () => {
            gsap.to(front, { y: -8, rotate: -4, duration: 0.4, ease: 'power2.out' });
            gsap.to(mid, { x: 16, rotate: 9, duration: 0.4, ease: 'power2.out' });
            gsap.to(back, { x: -20, rotate: -12, duration: 0.4, ease: 'power2.out' });
        });

        cardStack.addEventListener('mouseleave', () => {
            gsap.to(front, { y: 0, rotate: -2, duration: 0.4, ease: 'power2.out' });
            gsap.to(mid, { x: 10, rotate: 6, duration: 0.4, ease: 'power2.out' });
            gsap.to(back, { x: -14, rotate: -9, duration: 0.4, ease: 'power2.out' });
        });
    }

    /* ---------- Ambient float on the glow behind cards ---------- */
    gsap.to('.hero-glow', {
        y: 20,
        x: 10,
        duration: 4,
        ease: 'sine.inOut',
        repeat: -1,
        yoyo: true,
    });

    /* ---------- Features: scroll-triggered reveal ---------- */
    if (window.ScrollTrigger) {
        gsap.registerPlugin(ScrollTrigger);

        gsap.from('.features-head > *', {
            scrollTrigger: {
                trigger: '.features-head',
                start: 'top 80%',
            },
            y: 24,
            opacity: 0,
            duration: 0.7,
            stagger: 0.1,
            ease: 'power3.out',
        });

        gsap.utils.toArray('[data-feature]').forEach((panel, i) => {
            gsap.from(panel, {
                scrollTrigger: {
                    trigger: panel,
                    start: 'top 85%',
                },
                y: 36,
                opacity: 0,
                duration: 0.7,
                delay: i * 0.12,
                ease: 'power3.out',
            });
        });

        // Type-on effect for the "capture" mini-card once visible
        const typeText = document.querySelector('.type-text');
        if (typeText) {
            const fullText = typeText.textContent;
            ScrollTrigger.create({
                trigger: '.mini-card--writing',
                start: 'top 80%',
                once: true,
                onEnter: () => {
                    typeText.textContent = '';
                    let i = 0;
                    const interval = setInterval(() => {
                        typeText.textContent = fullText.slice(0, i + 1);
                        i++;
                        if (i === fullText.length) clearInterval(interval);
                    }, 45);
                },
            });
        }

        /* ---------- How it works: steps reveal ---------- */
        gsap.utils.toArray('[data-step]').forEach((step, i) => {
            const marker = step.querySelector('.step-marker');
            const tlStep = gsap.timeline({
                scrollTrigger: {
                    trigger: step,
                    start: 'top 85%',
                },
                delay: i * 0.15,
            });

            tlStep
                .from(marker, {
                    scale: 0,
                    opacity: 0,
                    duration: 0.5,
                    ease: 'back.out(2)',
                })
                .from(
                    [step.querySelector('.step-title'), step.querySelector('.step-desc')],
                    { y: 16, opacity: 0, duration: 0.5, stagger: 0.08, ease: 'power2.out' },
                    '-=0.2'
                );
        });

        /* ---------- Final CTA reveal ---------- */
        gsap.from('[data-reveal-cta]', {
            scrollTrigger: {
                trigger: '.final-cta',
                start: 'top 75%',
            },
            y: 24,
            opacity: 0,
            duration: 0.7,
            stagger: 0.1,
            ease: 'power3.out',
        });

        /* ---------- Footer fade-up ---------- */
        gsap.from('.footer-top > *', {
            scrollTrigger: {
                trigger: '.site-footer',
                start: 'top 90%',
            },
            y: 18,
            opacity: 0,
            duration: 0.6,
            stagger: 0.08,
            ease: 'power2.out',
        });
    }
});
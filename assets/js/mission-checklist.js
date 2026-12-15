(() => {
    'use strict';

    const root = document.getElementById('mission-validation');
    if (!root) return;

    const boxes = [
        ...root.querySelectorAll('input[type=checkbox][data-key]')
    ];

    const sections = [
        ...root.querySelectorAll('.mvc-section')
    ];

    const counts = root.querySelector('#mvc-count');
    const progress = root.querySelector('#mvc-progress');
    const status = root.querySelector('#mvc-status');
    const storageNotice = root.querySelector('#mvc-storage');

    const storageKey =
        'sob:mission-validation:' +
        location.pathname.replace(/\/$/, '');

    function failure() {
        storageNotice.hidden = false;
        storageNotice.textContent =
            'Browser storage is unavailable. Progress will not survive a refresh.';
    }

    // Load saved progress
    try {
        const saved = JSON.parse(
            localStorage.getItem(storageKey) || '{}'
        );

        boxes.forEach(box => {
            box.checked = saved?.[box.dataset.key] === true;
        });
    } catch (_) {
        failure();
    }

    // Update checklist progress
    function refresh() {
        const total = boxes.length;
        const checked = boxes.filter(box => box.checked).length;

        const percent = total
            ? Math.round(checked / total * 100)
            : 0;

        counts.textContent =
            checked + ' / ' + total + ' (' + percent + '%)';

        progress.value = percent;

        sections.forEach(section => {
            const items = [
                ...section.querySelectorAll('input[type=checkbox]')
            ];

            section.querySelector('.mvc-section-count').textContent =
                items.length
                    ? items.filter(box => box.checked).length +
                      ' / ' + items.length
                    : 'Guidance';
        });

        const complete = total > 0 && checked === total;
        const final = root.dataset.complete === 'true';

        status.textContent = complete
            ? (
                final
                    ? 'All checklist items marked complete. This is a self-check, not formal approval.'
                    : 'All currently listed items checked. This draft is not a complete checklist.'
            )
            : (total - checked) + ' listed requirements remaining.';

        status.classList.toggle('mvc-done', complete && final);
    }

    // Save checklist progress
    function save() {
        try {
            localStorage.setItem(
                storageKey,
                JSON.stringify(
                    Object.fromEntries(
                        boxes.map(box => [
                            box.dataset.key,
                            box.checked
                        ])
                    )
                )
            );
        } catch (_) {
            failure();
        }

        refresh();
    }

    boxes.forEach(box => {
        box.addEventListener('change', save);
    });

    // Expand all sections
    root.querySelector('#mvc-expand').addEventListener('click', () => {
        sections.forEach(section => {
            section.open = true;
        });
    });

    // Collapse all sections
    root.querySelector('#mvc-collapse').addEventListener('click', () => {
        sections.forEach(section => {
            section.open = false;
        });
    });

    // Reset checklist
    root.querySelector('#mvc-reset').addEventListener('click', () => {
        if (!window.confirm(
            'Clear all checked items and start a new mission checklist?'
        )) return;

        boxes.forEach(box => {
            box.checked = false;
        });

        save();
    });

    // Copy buttons
    root.querySelectorAll('.mvc-copy-btn').forEach(button => {
        const feedback = button.parentElement.querySelector(
            '.mvc-copy-feedback'
        );

        let timer;

        button.addEventListener('click', async () => {
            clearTimeout(timer);

            try {
                await navigator.clipboard.writeText(button.dataset.copy);

                button.textContent = 'Copied!';
                feedback.textContent = 'Copied to clipboard.';
            } catch (_) {
                button.textContent = 'Copy failed';
                feedback.textContent =
                    'Select the text and copy it manually.';
            }

            timer = setTimeout(() => {
                button.textContent = 'Copy';
                feedback.textContent = '';
            }, 2500);
        });
    });

    // Initialize checklist
    refresh();

})();
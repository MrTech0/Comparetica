export function initCustomSelects() {
  const nativeSelects = document.querySelectorAll<HTMLSelectElement>('select.m3-select');
  nativeSelects.forEach(select => {
    if (select.dataset.customized) return;
    select.dataset.customized = 'true';

    select.style.display = 'none';

    const wrapper = document.createElement('div');
    wrapper.className = 'm3-custom-select';
    if (select.classList.contains('m3-select-sm')) {
      wrapper.classList.add('m3-select-sm');
    }
    if (select.id) {
      wrapper.id = 'custom-select-for-' + select.id;
    }

    const trigger = document.createElement('div');
    trigger.className = 'm3-custom-select-trigger';

    const triggerText = document.createElement('span');
    const selectedOption = select.options[select.selectedIndex];
    triggerText.textContent = selectedOption ? selectedOption.textContent : '-- Seleccionar --';

    const arrowSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrowSvg.setAttribute('class', 'm3-custom-select-arrow');
    arrowSvg.setAttribute('viewBox', '0 0 24 24');
    const arrowPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    arrowPath.setAttribute('d', 'M7 10l5 5 5-5z');
    arrowSvg.appendChild(arrowPath);

    trigger.appendChild(triggerText);
    trigger.appendChild(arrowSvg);
    wrapper.appendChild(trigger);

    const optionsContainer = document.createElement('div');
    optionsContainer.className = 'm3-custom-select-options';
    wrapper.appendChild(optionsContainer);

    const populateOptions = () => {
      optionsContainer.innerHTML = '';
      Array.from(select.options).forEach(opt => {
        const optEl = document.createElement('div');
        optEl.className = 'm3-custom-select-option';
        if (opt.value === select.value) {
          optEl.classList.add('active');
        }
        optEl.textContent = opt.textContent;
        optEl.dataset.value = opt.value;

        optEl.addEventListener('click', e => {
          e.stopPropagation();
          select.value = opt.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          select.dispatchEvent(new Event('input', { bubbles: true }));
          wrapper.classList.remove('open');
        });

        optionsContainer.appendChild(optEl);
      });

      const currentSelected = select.options[select.selectedIndex];
      triggerText.textContent = currentSelected ? currentSelected.textContent : '-- Seleccionar --';
    };

    populateOptions();

    const protoDescriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    const { get: readValue, set: writeValue } = protoDescriptor ?? {};
    if (readValue && writeValue) {
      Object.defineProperty(select, 'value', {
        get() {
          return readValue.call(this);
        },
        set(val: string) {
          writeValue.call(this, val);
          populateOptions();
        },
        configurable: true,
      });
    }

    select.parentNode?.insertBefore(wrapper, select.nextSibling);

    trigger.addEventListener('click', e => {
      e.stopPropagation();
      if (select.disabled) return;
      document.querySelectorAll('.m3-custom-select').forEach(cs => {
        if (cs !== wrapper) cs.classList.remove('open');
      });
      wrapper.classList.toggle('open');
    });

    select.addEventListener('change', () => {
      populateOptions();
    });

    const form = select.form;
    if (form) {
      form.addEventListener('reset', () => {
        setTimeout(() => {
          populateOptions();
        }, 0);
      });
    }

    const observer = new MutationObserver(() => {
      populateOptions();
    });
    observer.observe(select, { childList: true, subtree: true });
  });
}

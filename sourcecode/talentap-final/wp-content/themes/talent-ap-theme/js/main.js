/**
 * Talent AP Theme - Main JavaScript
 * @package TalentAP
 */

(function ($) {
  'use strict';

  /* ==========================================
     PRELOADER / SPINNER
     ========================================== */
  function initPreloader() {
    const preloader = document.getElementById('tap-preloader');
    if (!preloader) return;

    window.addEventListener('load', function () {
      setTimeout(function () {
        preloader.classList.add('loaded');
      }, 500);
    });
  }

  /* ==========================================
     SIDE NAVIGATION
     ========================================== */
  function initSideNav() {
    const menuBtn = document.getElementById('menu-btn');
    const sideNav = document.getElementById('side-nav');
    const navOverlay = document.getElementById('nav-overlay');
    const closeBtn = document.getElementById('side-nav-close');

    function openNav() {
      sideNav && sideNav.classList.add('active');
      navOverlay && navOverlay.classList.add('active');
      document.body.style.overflow = 'hidden';
    }

    function closeNav() {
      sideNav && sideNav.classList.remove('active');
      navOverlay && navOverlay.classList.remove('active');
      document.body.style.overflow = '';
    }

    menuBtn && menuBtn.addEventListener('click', openNav);
    closeBtn && closeBtn.addEventListener('click', closeNav);
    navOverlay && navOverlay.addEventListener('click', closeNav);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeNav();
    });

    // Dropdown toggle
    const navItems = document.querySelectorAll('.side-nav-item.has-dropdown');
    navItems.forEach(function (item) {
      const link = item.querySelector('.side-nav-link');
      link && link.addEventListener('click', function (e) {
        e.preventDefault();
        const isActive = item.classList.contains('active');
        navItems.forEach(function (i) { i.classList.remove('active'); });
        if (!isActive) item.classList.add('active');
      });
    });
  }

  /* ==========================================
     SEARCH OVERLAY
     ========================================== */
  function initSearch() {
    const searchBtn = document.getElementById('search-btn');
    const searchOverlay = document.getElementById('search-overlay');
    const searchClose = document.getElementById('search-overlay-close');
    const searchInput = document.getElementById('search-overlay-input');

    function openSearch() {
      searchOverlay && searchOverlay.classList.add('active');
      setTimeout(function () { searchInput && searchInput.focus(); }, 100);
    }

    function closeSearch() {
      searchOverlay && searchOverlay.classList.remove('active');
    }

    searchBtn && searchBtn.addEventListener('click', openSearch);
    searchClose && searchClose.addEventListener('click', closeSearch);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && searchOverlay && searchOverlay.classList.contains('active')) {
        closeSearch();
      }
    });
  }

  /* ==========================================
     ACTIVITY CALENDAR
     ========================================== */
  function initCalendar() {
    const calendarEl = document.getElementById('tap-calendar');
    if (!calendarEl) return;

    let currentDate = new Date();
    let currentMonth = currentDate.getMonth();
    let currentYear = currentDate.getFullYear();

    // Sample events — WordPress will inject these via wp_localize_script
    const events = (typeof tapCalendarEvents !== 'undefined') ? tapCalendarEvents : {
      '2026-04-10': [{ title: 'Orientation Day', time: '10:00 AM', desc: 'Welcome session for new Vizag batch 2024' }],
      '2026-04-14': [{ title: 'NEAT Assessment', time: '09:00 AM', desc: 'Quarterly NEAT assessment for members' }],
      '2026-04-22': [{ title: 'Industry Connect', time: '03:00 PM', desc: 'Networking session with industry professionals' }],
    };

    function renderCalendar(month, year) {
      const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const firstDay = new Date(year, month, 1).getDay();
      const today = new Date();

      const monthLabel = document.getElementById('cal-title');
      const grid = document.getElementById('cal-grid');
      if (!monthLabel || !grid) return;

      monthLabel.textContent = monthNames[month] + ' ' + year;
      grid.innerHTML = '';

      for (let i = 0; i < firstDay; i++) {
        grid.insertAdjacentHTML('beforeend', '<div class="calendar-day empty"></div>');
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        const isToday = (d === today.getDate() && month === today.getMonth() && year === today.getFullYear());
        const hasEvent = events[dateStr] ? ' has-event' : '';
        grid.insertAdjacentHTML('beforeend',
          '<div class="calendar-day' + (isToday ? ' today' : '') + hasEvent + '" data-date="' + dateStr + '">' + d + '</div>'
        );
      }

      // Day click
      grid.querySelectorAll('.calendar-day:not(.empty)').forEach(function (day) {
        day.addEventListener('click', function () {
          const date = this.dataset.date;
          const dayEvents = events[date];
          if (dayEvents && dayEvents.length > 0) {
            openActivityModal(date, dayEvents[0]);
          }
        });
      });
    }

    // Prev/Next buttons
    const prevBtn = document.getElementById('cal-prev');
    const nextBtn = document.getElementById('cal-next');

    prevBtn && prevBtn.addEventListener('click', function () {
      currentMonth--;
      if (currentMonth < 0) { currentMonth = 11; currentYear--; }
      renderCalendar(currentMonth, currentYear);
    });

    nextBtn && nextBtn.addEventListener('click', function () {
      currentMonth++;
      if (currentMonth > 11) { currentMonth = 0; currentYear++; }
      renderCalendar(currentMonth, currentYear);
    });

    renderCalendar(currentMonth, currentYear);
  }

  /* ==========================================
     ACTIVITY MODAL
     ========================================== */
  function openActivityModal(dateStr, event) {
    const modal = document.getElementById('activity-modal');
    if (!modal) return;

    const parts = dateStr.split('-');
    const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];

    const month = modal.querySelector('.modal-month');
    const day = modal.querySelector('.modal-day');
    const title = modal.querySelector('.modal-event-title');
    const time = modal.querySelector('.modal-event-time');
    const desc = modal.querySelector('.modal-event-desc');

    if (month) month.textContent = months[parseInt(parts[1]) - 1];
    if (day) day.textContent = parseInt(parts[2]);
    if (title) title.textContent = event.title;
    if (time) time.textContent = event.time;
    if (desc) desc.textContent = event.desc;

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function initActivityModal() {
    const modal = document.getElementById('activity-modal');
    if (!modal) return;

    const closeBtn = modal.querySelector('.modal-close, .btn-close-modal');
    closeBtn && closeBtn.addEventListener('click', function () {
      modal.classList.remove('active');
      document.body.style.overflow = '';
    });

    modal.addEventListener('click', function (e) {
      if (e.target === modal) {
        modal.classList.remove('active');
        document.body.style.overflow = '';
      }
    });
  }

  /* ==========================================
     ACTIVITIES TABS
     ========================================== */
  function initActivityTabs() {
    const tabs = document.querySelectorAll('.tab-btn[data-tab]');
    const panels = document.querySelectorAll('.tab-panel');

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        const target = this.dataset.tab;
        tabs.forEach(function (t) { t.classList.remove('active'); });
        panels.forEach(function (p) { p.style.display = 'none'; });
        this.classList.add('active');
        const panel = document.getElementById('tab-' + target);
        if (panel) panel.style.display = 'block';
      });
    });
  }

  /* ==========================================
     NEWS FILTER
     ========================================== */
  function initNewsFilter() {
    const filterBtns = document.querySelectorAll('.news-filter-btn');
    const newsCards = document.querySelectorAll('.news-card');

    filterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const filter = this.dataset.filter;
        filterBtns.forEach(function (b) { b.classList.remove('active'); });
        this.classList.add('active');

        newsCards.forEach(function (card) {
          if (filter === 'all' || card.dataset.category === filter) {
            card.style.display = '';
            card.style.animation = 'fadeIn 0.3s ease';
          } else {
            card.style.display = 'none';
          }
        });
      });
    });
  }

  /* ==========================================
     GALLERY FILTER + LIGHTBOX
     ========================================== */
  function initGallery() {
    // Filter
    const filterBtns = document.querySelectorAll('.gallery-filter-btn');
    const galleryItems = document.querySelectorAll('.gallery-item');

    filterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const filter = this.dataset.filter;
        filterBtns.forEach(function (b) { b.classList.remove('active'); });
        this.classList.add('active');

        galleryItems.forEach(function (item) {
          if (filter === 'all' || item.dataset.category === filter) {
            item.style.display = '';
          } else {
            item.style.display = 'none';
          }
        });
      });
    });

    // Lightbox
    const lightbox = document.getElementById('gallery-lightbox');
    const lightboxImg = lightbox ? lightbox.querySelector('.lightbox-img') : null;
    let currentImgIndex = 0;
    const visibleImages = [];

    galleryItems.forEach(function (item, idx) {
      item.addEventListener('click', function () {
        const img = this.querySelector('img');
        if (!img || !lightbox || !lightboxImg) return;
        lightboxImg.src = img.src;
        lightboxImg.alt = img.alt;
        currentImgIndex = idx;
        lightbox.classList.add('active');
        document.body.style.overflow = 'hidden';
      });
    });

    const closeBtn = lightbox ? lightbox.querySelector('.lightbox-close') : null;
    const prevBtn = lightbox ? lightbox.querySelector('.lightbox-nav.prev') : null;
    const nextBtn = lightbox ? lightbox.querySelector('.lightbox-nav.next') : null;

    closeBtn && closeBtn.addEventListener('click', function () {
      lightbox.classList.remove('active');
      document.body.style.overflow = '';
    });

    lightbox && lightbox.addEventListener('click', function (e) {
      if (e.target === lightbox) {
        lightbox.classList.remove('active');
        document.body.style.overflow = '';
      }
    });

    prevBtn && prevBtn.addEventListener('click', function () {
      currentImgIndex = (currentImgIndex - 1 + galleryItems.length) % galleryItems.length;
      const img = galleryItems[currentImgIndex].querySelector('img');
      if (img && lightboxImg) { lightboxImg.src = img.src; lightboxImg.alt = img.alt; }
    });

    nextBtn && nextBtn.addEventListener('click', function () {
      currentImgIndex = (currentImgIndex + 1) % galleryItems.length;
      const img = galleryItems[currentImgIndex].querySelector('img');
      if (img && lightboxImg) { lightboxImg.src = img.src; lightboxImg.alt = img.alt; }
    });

    document.addEventListener('keydown', function (e) {
      if (!lightbox || !lightbox.classList.contains('active')) return;
      if (e.key === 'ArrowLeft') prevBtn && prevBtn.click();
      if (e.key === 'ArrowRight') nextBtn && nextBtn.click();
      if (e.key === 'Escape') closeBtn && closeBtn.click();
    });
  }

  /* ==========================================
     SCROLL TO TOP
     ========================================== */
  function initScrollTop() {
    const btn = document.getElementById('scroll-top-btn');
    if (!btn) return;

    window.addEventListener('scroll', function () {
      btn.classList.toggle('visible', window.scrollY > 400);
    });

    btn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* ==========================================
     NEWSLETTER FORM
     ========================================== */
  function initNewsletter() {
    const form = document.getElementById('newsletter-form');
    if (!form) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      const emailInput = form.querySelector('input[type="email"]');
      const submitBtn = form.querySelector('.submit-btn');
      const email = emailInput ? emailInput.value.trim() : '';

      if (!email) return;

      submitBtn && (submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>');

      $.post(tapData.ajaxUrl, {
        action: 'tap_newsletter',
        email: email,
        nonce: tapData.nonce,
      }, function (response) {
        if (response.success) {
          form.innerHTML = '<p style="color:#16A34A;font-weight:600;padding:16px;"><i class="fas fa-check-circle"></i> ' + response.data.message + '</p>';
        } else {
          submitBtn && (submitBtn.innerHTML = 'Subscribe <i class="fas fa-paper-plane"></i>');
          alert(response.data.message);
        }
      });
    });
  }

  /* ==========================================
     CONTACT FORM
     ========================================== */
  function initContactForm() {
    const form = document.getElementById('tap-contact-form');
    if (!form) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      const submitBtn = form.querySelector('[type="submit"]');
      const originalText = submitBtn ? submitBtn.innerHTML : 'Submit';

      submitBtn && (submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...');

      const formData = {
        action: 'tap_contact',
        nonce: tapData.nonce,
        name: form.querySelector('[name="name"]') ? form.querySelector('[name="name"]').value : '',
        email: form.querySelector('[name="email"]') ? form.querySelector('[name="email"]').value : '',
        phone: form.querySelector('[name="phone"]') ? form.querySelector('[name="phone"]').value : '',
        message: form.querySelector('[name="message"]') ? form.querySelector('[name="message"]').value : '',
      };

      $.post(tapData.ajaxUrl, formData, function (response) {
        submitBtn && (submitBtn.innerHTML = originalText);
        if (response.success) {
          form.reset();
          const msg = document.createElement('div');
          msg.className = 'form-success-msg';
          msg.style.cssText = 'background:#DCFCE7;color:#16A34A;padding:16px;border-radius:8px;margin-top:16px;font-weight:600;';
          msg.innerHTML = '<i class="fas fa-check-circle"></i> ' + response.data.message;
          form.appendChild(msg);
          setTimeout(function () { msg.remove(); }, 5000);
        } else {
          alert(response.data.message);
        }
      });
    });
  }

  /* ==========================================
     COOKIE BANNER
     ========================================== */
  function initCookieBanner() {
    const banner = document.getElementById('cookie-banner');
    if (!banner) return;

    if (!localStorage.getItem('tap_cookies_accepted')) {
      setTimeout(function () { banner.classList.add('show'); }, 1500);
    }

    const acceptBtn = banner.querySelector('.cookie-accept');
    const declineBtn = banner.querySelector('.cookie-decline');

    acceptBtn && acceptBtn.addEventListener('click', function () {
      localStorage.setItem('tap_cookies_accepted', '1');
      banner.classList.remove('show');
    });

    declineBtn && declineBtn.addEventListener('click', function () {
      banner.classList.remove('show');
    });
  }

  /* ==========================================
     HEADER STICKY / SCROLL EFFECTS
     ========================================== */
  function initHeaderEffects() {
    const header = document.getElementById('site-header');
    if (!header) return;

    window.addEventListener('scroll', function () {
      if (window.scrollY > 50) {
        header.style.boxShadow = '0 2px 30px rgba(0,0,0,0.12)';
      } else {
        header.style.boxShadow = '0 2px 20px rgba(0,0,0,0.08)';
      }
    });
  }

  /* ==========================================
     ANIMATE ON SCROLL (Simple)
     ========================================== */
  function initScrollAnimation() {
    const elements = document.querySelectorAll('.council-card, .initiative-card, .news-card, .gallery-item, .member-card, .mentor-card, .board-member-card');

    if (!('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.style.opacity = '1';
          entry.target.style.transform = 'translateY(0)';
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1 });

    elements.forEach(function (el) {
      el.style.opacity = '0';
      el.style.transform = 'translateY(20px)';
      el.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
      observer.observe(el);
    });
  }

  /* ==========================================
     INIT ALL
     ========================================== */
  document.addEventListener('DOMContentLoaded', function () {
    initPreloader();
    initSideNav();
    initSearch();
    initCalendar();
    initActivityModal();
    initActivityTabs();
    initNewsFilter();
    initGallery();
    initScrollTop();
    initNewsletter();
    initContactForm();
    initCookieBanner();
    initHeaderEffects();
    initScrollAnimation();
  });

})(jQuery);

(function ($) {
    'use strict';
    let isSubmitting = false;
    var backendurl = (typeof backendurl !== 'undefined')
        ? backendurl
        : 'https://talentap.memberstudio.in/api/v1';
//     var backendurl = (typeof backendurl !== 'undefined')
//         ? backendurl
//         : 'http://apdti.memberstudiotest.lan/api/v1';


    const form                     = document.getElementById('mem-app-form');
    const logoInput                = document.getElementById('mem-logo');
    const logoPreviewDiv           = document.getElementById('logoPreview');
    const logoImage                = document.getElementById('logoImage');
    const previewModal             = document.getElementById('mem-preview');
    const previewContent           = document.getElementById('mem-preview-content');
    const successPanel             = document.getElementById('mem-success');
    const overlay                  = document.getElementById('mem-overlay');
    const membershipCategorySelect = document.getElementById('membershipCategory');
	let Shortcode=null;
    // ── State ────────────────────────────────────────────────
    let membershipCategories   = [];
    let selectedMembershipData = null;
    let currentFormMode        = 'institution'; // 'institution' | 'charter' | 'startup'

    // ── Disable ALL browser-native validation on this form ───
    // Without this, inputs with `required` in HTML block $.ajax before it fires.
    if (form) form.setAttribute('novalidate', 'true');

    // ─── Spinner ─────────────────────────────────────────────
    const showSpinner = (text) => {
        const preloader     = document.getElementById('tap-preloader');
        const preloaderText = document.querySelector('.tap-preloader-text');
        if (preloader) {
            if (text && preloaderText) preloaderText.textContent = text;
            preloader.style.background      = 'none';
            preloader.style.backgroundColor = 'transparent';
            preloader.style.zIndex          = '1000001';
            preloader.classList.remove('loaded');
            preloader.style.display         = 'flex';
            preloader.style.opacity         = '1';
            preloader.style.visibility      = 'visible';
        }
    };
    const hideSpinner = () => {
        const preloader = document.getElementById('tap-preloader');
        if (preloader) {
            preloader.classList.add('loaded');
            setTimeout(() => { preloader.style.display = 'none'; preloader.style.background = ''; }, 500);
        }
    };

    const getDeviceType = () => {
        const ua = navigator.userAgent;
        if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) return "Tablet";
        if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(ua)) return "Mobile";
        return "Web";
    };

    
    function loadMembershipCategories() {
        if (!membershipCategorySelect) return;
        membershipCategorySelect.innerHTML = '<option value="">Loading categories...</option>';

        // Fire both API calls in parallel
        const feePromise = $.ajax({ url: backendurl + '/getcurrentcyclefeedata', type: 'GET', dataType: 'json' });
        const catPromise = $.ajax({ url: backendurl + '/memshiptypes',           type: 'GET', dataType: 'json' });

        $.when(feePromise, catPromise).then(
            function (feeRes, catRes) {
                const feeData = feeRes[0];
                const catData = catRes[0];
//                 console.log('loadMembershipCategories: API success', {
//                     categories: catData.status && Array.isArray(catData.data) ? catData.data.length : 0,
//                     feeItems: feeData.status && Array.isArray(feeData.data) ? feeData.data.length : 0
//                 });

                // 1. Populate dropdown + wire up buttons with real mbty_id
                if (catData.status && Array.isArray(catData.data)) {
                    membershipCategories = catData.data;
                    membershipCategorySelect.innerHTML = '<option value="">-- Select Membership Category --</option>';

                    membershipCategories.forEach(function (item) {
                        // Dropdown option
                        const opt = document.createElement('option');
                        opt.value       = item.mbty_id;
                        opt.textContent = item.mbty_name || item.mbty_shortcode;
                        membershipCategorySelect.appendChild(opt);

                        // Wire button onclick with membership shortcode only
                        const btn = document.getElementById('btn-' + item.mbty_shortcode);
                        if (btn) {
                            btn.onclick = function () { openMemModal(item.mbty_shortcode); };
                        }
                    });
                } else {
                    membershipCategorySelect.innerHTML = '<option value="">No categories available</option>';
                }

               
					// 2. Update price spans using shortcode
					if (feeData.status && Array.isArray(feeData.data)) {
						feeData.data.forEach(function (item) {
							const priceEl = document.getElementById('price-' + item.mbty_shortcode);

							if (priceEl) {
								const fee = item.mmbf_fee ? parseFloat(item.mmbf_fee) : 0;
								const entryFee = item.mmbf_entryfee ? parseFloat(item.mmbf_entryfee) : 0;

								const total = fee + entryFee;

								priceEl.textContent = '₹' + total.toLocaleString('en-IN');
							}
						});
					}
            },
            function () {
                membershipCategorySelect.innerHTML = '<option value="">Unable to load categories</option>';
                console.error('loadMembershipCategories: failed to load categories from API');
            }
        );
    }

    function fetchDetailedTierData(mbty_id) {
        if (!mbty_id) { selectedMembershipData = null; return; }

        // Immediate fallback so selectedMembershipData is never null if API is slow
        const seedFallback = () => {
            const cat = membershipCategories.find(c => c.mbty_id == mbty_id);
            if (cat) {
                selectedMembershipData = {
                    mbty_id       : cat.mbty_id,
                    mbty_name     : cat.mbty_name     || cat.mbty_shortcode || '',
                    mbty_shortcode: cat.mbty_shortcode || '',
                    mmbt_id       : null,
                    mbti_id       : null,
                    mmbt_shortcode: ''
                };
            }
        };
        seedFallback(); // apply immediately; overwritten if API succeeds

        $.ajax({
            url: backendurl + '/membertypesfortires?memshiptype_id=' + mbty_id,
            type: 'GET', dataType: 'json',
            success: function (result) {
                if (result && result.status === true && result.data && result.data.length > 0) {
                    selectedMembershipData = result.data[0];
                    //console.log('fetchDetailedTierData: tier data loaded', selectedMembershipData);
                } else {
                    seedFallback();
                    console.warn('fetchDetailedTierData: empty tier data, using fallback');
                }
            },
            error: function () {
                seedFallback();
            }
        });
    }

    // ─────────────────────────────────────────────────────────
    // 2. Institution logo preview
    // ─────────────────────────────────────────────────────────
    if (logoInput) {
        logoInput.addEventListener('change', function () {
            const file         = this.files[0];
            const errorDisplay = document.getElementById('logo-error-text');
            const showLogoError = (msg) => {
                if (errorDisplay) { errorDisplay.textContent = msg; errorDisplay.classList.add('show'); this.classList.add('invalid'); }
            };
            if (errorDisplay) { errorDisplay.classList.remove('show'); this.classList.remove('invalid'); }
            if (file) {
                const fileExt = file.name.split('.').pop().toLowerCase();
                if (!['image/jpeg','image/jpg','image/png'].includes(file.type) || !['jpg','jpeg','png'].includes(fileExt)) {
                    showLogoError("Invalid format! Please use JPG or PNG only."); this.value = "";
                    if (logoPreviewDiv) logoPreviewDiv.style.display = 'none'; return;
                }
                if (file.size > 2 * 1024 * 1024) {
                    showLogoError("File too large! Max size is 2MB."); this.value = "";
                    if (logoPreviewDiv) logoPreviewDiv.style.display = 'none'; return;
                }
                const reader = new FileReader();
                reader.onload = (e) => {
                    if (logoImage) logoImage.src = e.target.result;
                    if (logoPreviewDiv) logoPreviewDiv.style.display = 'block';
                };
                reader.readAsDataURL(file);
            } else {
                if (logoPreviewDiv) logoPreviewDiv.style.display = 'none';
            }
        });
    }

    // ─────────────────────────────────────────────────────────
    // 3. Modal open / close
    // ─────────────────────────────────────────────────────────
    window.openMemModal = function (param) {
        if (form) form.reset();
        if (logoPreviewDiv) logoPreviewDiv.style.display = 'none';

        $(form).find('.invalid').removeClass('invalid');
        $(form).find('.mem-error-text').removeClass('show').text('');
        const errP = document.getElementById('mem-error-panel');
        if (errP) errP.style.display = 'none';
        if (successPanel) successPanel.style.display = 'none';

        // Reset preview panel and submit button state
        form.style.display       = 'block';
        previewModal.style.display = 'none';
        if (previewContent) previewContent.innerHTML = '';
        isSubmitting = false;
        const confirmBtnReset = document.getElementById('mem-confirm-btn');
        if (confirmBtnReset) {
            confirmBtnReset.disabled  = false;
            confirmBtnReset.innerHTML = 'Confirm &amp; Submit';
        }

        $('#affil-univ-row, #mem-affil-univ-other').hide();
        $('#logo-error-text').removeClass('show').text('');
        $('#startup-logo-preview').hide();
        $('#startup-desc-count').text('1000 chars left');

        // Set currentFormMode BEFORE any DOM toggling
        const normalizedParam = (typeof param === 'string' && /^\d+$/.test(param)) ? Number(param) : param;
        const selectedCatItem   = membershipCategories.find(c => c.mbty_id == normalizedParam || (typeof normalizedParam === 'string' && c.mbty_shortcode === normalizedParam));
	
        let selectedShortcode = selectedCatItem ? selectedCatItem.mbty_shortcode : '';
		Shortcode = selectedShortcode;
        if (!selectedShortcode && typeof normalizedParam === 'string') {
            selectedShortcode = normalizedParam.trim().toUpperCase();
        }

        const modeByShortcode = {
            CHMS: 'charter',
            'CHARTER MEMBERSHIP ENQUIRY': 'charter',
            STIN: 'startup',
            'STARTUP MEMBERSHIP APPLICATION': 'startup'
        };

        currentFormMode = modeByShortcode[selectedShortcode] || 'institution';
        const isCharter = (currentFormMode === 'charter');
        const isStartup = (currentFormMode === 'startup');
        //console.log('openMemModal:', { param, normalizedParam, selectedShortcode, currentFormMode });

        // Store shortcode for later use
        if (selectedShortcode) {
            document.getElementById('mem-app-form').setAttribute('data-current-shortcode', selectedShortcode);
        }

        // Control institution category visibility
        const instCatLabel = document.querySelector('label:has(input[name="inst_category"])');
        const instCatSection = instCatLabel ? instCatLabel.closest('.mem-form-section') : null;
        const instCatOptions = document.querySelectorAll('.inst-cat-option');
        const instNameLabel = document.querySelector('label[for="mem-inst-name"]');
        // Show all options and section by default
        if (instCatSection) instCatSection.style.display = 'block';
        instCatOptions.forEach(option => {
            option.style.display = 'flex';
        });
        if (selectedShortcode === 'GRPC') {
            instNameLabel.textContent = '1. Name of the Group *';
        } else {
            instNameLabel.textContent = '1. Name of the Institution *';
        }
        if (selectedShortcode === 'ENCG') {
            // Engineering Colleges: hide University option, check Autonomous College
            document.querySelectorAll('.inst-cat-option[data-category="University"]').forEach(el => {
                el.style.display = 'none';
            });
            document.querySelector('input[name="inst_category"][value="Autonomous College"]').checked = true;
        } else if (selectedShortcode === 'UNCT') {
            // Universities: hide entire institution category section, pre-set University in payload
            if (instCatSection) instCatSection.style.display = 'none';
            document.querySelector('input[name="inst_category"][value="University"]').checked = true;
        } else if (selectedShortcode === 'GRPC') {
            // Group of Institutions: hide University option, check Autonomous College
            if (instCatSection) instCatSection.style.display = 'none';
                document.querySelector('input[name="inst_category"][value="Autonomous College"]').checked = true;
        }

        // Hide steps UI for Charter Membership
        const stepsUI = document.getElementById('mem-steps-ui');
        if (stepsUI) {
            if (selectedShortcode === 'CHMS') {
                stepsUI.style.display = 'none';
            } else {
                stepsUI.style.display = 'flex';
            }
        }

        // Toggle sections
        $('#section-institution-fields, #section-charter-fields, #section-startup-fields').hide();
        if (isCharter) {
            $('#section-charter-fields').show();
            $('#mem-modal-title').text('Charter Membership Enquiry');
        } else if (isStartup) {
            $('#section-startup-fields').show();
            $('#mem-modal-title').text('Startup Membership Application');
        } else {
            $('#section-institution-fields').show();
            $('#mem-modal-title').text('Membership Application');
        }

        // Dropdown population
        membershipCategorySelect.disabled = false;
        const existingHiddenCategory = form.querySelector('input[name="membership_category_id"][type="hidden"]');
        if (existingHiddenCategory) {
            existingHiddenCategory.remove();
        }

        const selectedCat = selectedCatItem || (typeof param === 'number'
            ? membershipCategories.find(c => c.mbty_id == param)
            : null);

        if (selectedCat) {
            membershipCategorySelect.innerHTML = '';
            const opt = document.createElement('option');
            opt.value = selectedCat.mbty_id;
            opt.textContent = selectedCat.mbty_name || selectedCat.mbty_shortcode;
            opt.selected = true;
            membershipCategorySelect.appendChild(opt);
            membershipCategorySelect.disabled = true;
            fetchDetailedTierData(selectedCat.mbty_id);

            const hiddenCategoryInput = document.createElement('input');
            hiddenCategoryInput.type = 'hidden';
            hiddenCategoryInput.name = 'membership_category_id';
            hiddenCategoryInput.value = selectedCat.mbty_id;
            hiddenCategoryInput.id = 'mem-hidden-category';
            form.appendChild(hiddenCategoryInput);
        } else {
            membershipCategorySelect.innerHTML = '<option value="">-- Select Membership Category --</option>';
            membershipCategories.forEach(function (item) {
                const opt = document.createElement('option');
                opt.value = item.mbty_id;
                opt.textContent = item.mbty_name || item.mbty_shortcode;
                membershipCategorySelect.appendChild(opt);
            });
        }

        form.style.display = 'block';
        previewModal.style.display = 'none';
        overlay.classList.add('open');
        document.body.style.overflow = 'hidden';
    };

    window.closeMemModal = function () {
        isSubmitting = false;
        overlay.classList.remove('open');
        document.body.style.overflow = '';
    };

    window.showErrorPanel = function (msg) {
        form.style.display = 'none';
        previewModal.style.display = 'none';
        if (successPanel) successPanel.style.display = 'none';
        const errP       = document.getElementById('mem-error-panel');
        const errMsgText = document.getElementById('mem-error-message');
        if (errP && errMsgText) {
            errMsgText.textContent = msg || "An unexpected error occurred.";
            errP.style.display = 'block';
        }
    };

    // ─────────────────────────────────────────────────────────
    // 4. Preview — reads currentFormMode (never :visible)
    // ─────────────────────────────────────────────────────────
    window.showPreview = function () {
//         console.log('showPreview called for mode:', currentFormMode, {
//             formExists: !!form,
//             previewModalExists: !!previewModal,
//             previewContentExists: !!previewContent
//         });

        const valid = validateForm();
        if (!valid) {
            console.warn('showPreview aborted: validateForm returned false', {
                currentFormMode,
                previewModalExists: !!previewModal
            });
            const fi = form.querySelector('.invalid');
            if (fi) fi.focus();
            return;
        }
        
        try {
            const data = new FormData(form);
            const val  = (key) => data.get(key)
                ? data.get(key)
                : '<span style="color:#9ca3af;font-style:italic;">Not provided</span>';

            let membershipName = "Not selected";
            if (membershipCategorySelect && membershipCategorySelect.selectedIndex !== -1)
                membershipName = membershipCategorySelect.options[membershipCategorySelect.selectedIndex].text;

            let html = '';
            if (currentFormMode === 'charter') {
                html = `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:0.85rem;">
                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;padding-bottom:6px;">Charter Membership Details</div>
                    <div><strong>Membership:</strong> ${membershipName}</div>
                    <div><strong>Salutation:</strong> ${val('salutation')}</div>
                    <div><strong>First Name:</strong> ${val('first_name')}</div>
                    <div><strong>Last Name:</strong> ${val('last_name')}</div>
                    <div><strong>Designation:</strong> ${val('designation')}</div>
                    <div><strong>Company:</strong> ${val('company')}</div>
                    <div><strong>Email:</strong> ${val('email')}</div>
                    <div><strong>Mobile:</strong> ${val('mobile')}</div>
                    <div><strong>Exp in Years:</strong> ${val('exp_years')}</div>
                    <div><strong>Location:</strong> ${val('charter_location')}</div>
                    <div style="grid-column:span 2;"><strong>LinkedIn URL:</strong> ${val('linkedin_url')}</div>
                    <div style="grid-column:span 2;background:#f3f4f6;padding:10px;border-radius:8px;">
                        <strong>Profile Summary:</strong><br>
                        <div style="margin-top:5px;white-space:pre-wrap;line-height:1.6;">${val('profile_summary')}</div>
                    </div>
                    <div style="grid-column:span 2;background:#f3f4f6;padding:10px;border-radius:8px;">
                        <strong>Contribution Plan:</strong><br>
                        <div style="margin-top:5px;white-space:pre-wrap;line-height:1.6;">${val('contribution_plan')}</div>
                    </div>
                </div>`;

            } else if (currentFormMode === 'startup') {
                const focuses       = Array.from(form.querySelectorAll('input[name="startup_business_focus[]"]:checked')).map(cb => cb.value);
                const affiliations  = Array.from(form.querySelectorAll('input[name="startup_affiliations[]"]:checked')).map(cb => cb.value);
                const slSrc         = $('#startup-logo-img').attr('src') || '';
                const repSameAsHead = $('#rep-same-as-head').is(':checked');
                html = `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:0.85rem;">
                    <div style="grid-column:span 2;text-align:center;padding:10px;border:1px dashed #ddd;border-radius:8px;">
                        ${slSrc
                            ? `<img src="${slSrc}" style="max-height:70px;display:block;margin:0 auto;">`
                            : '<div style="color:#9ca3af;">No Startup Logo</div>'}
                    </div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">1. Company Details</div>
                    <div style="grid-column:span 2;"><strong>Full Name:</strong> ${val('startup_company_name')}</div>
                    <div><strong>Display Name:</strong> ${val('startup_display_name')}</div>
                    <div><strong>Unique Code:</strong> ${val('startup_unique_code')}</div>
                    <div><strong>Est. Date:</strong> ${val('startup_est_month')} ${val('startup_est_year')}</div>
                    <div><strong>Legal Structure:</strong> ${val('startup_legal_structure')}</div>
                    <div><strong>Foreign Subsidiary:</strong> ${val('startup_foreign_subsidiary') === 'Y' ? 'Yes' : 'No'}</div>
                    <div style="grid-column:span 2;"><strong>Website:</strong> ${val('startup_website')}</div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">2. Business & Scale</div>
                    <div><strong>Total Headcount:</strong> ${val('startup_total_headcount')}</div>
                    <div><strong>Revenue:</strong> ${val('startup_revenue')}</div>
                    <div style="grid-column:span 2;"><strong>Business Focus:</strong> ${focuses.join(', ') || 'None'}</div>
                    <div style="grid-column:span 2;"><strong>Specializations:</strong> ${val('startup_key_spec')}</div>
                    <div style="grid-column:span 2;"><strong>Affiliations:</strong> ${affiliations.join(', ') || 'None'}</div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">3. Location in AP</div>
                    <div><strong>Nearest City:</strong> ${val('startup_city')}</div>
                    <div><strong>Loc. Headcount:</strong> ${val('startup_loc_headcount')}</div>
                    <div style="grid-column:span 2;"><strong>Incubation Center:</strong> ${val('startup_incubation_center')}</div>
                    <div style="grid-column:span 2;"><strong>Address:</strong> ${val('startup_address')}</div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">4. Company Head</div>
                    <div><strong>Name:</strong> ${val('head_salutation')} ${val('head_first_name')} ${val('head_last_name')}</div>
                    <div><strong>Designation:</strong> ${val('head_designation')}</div>
                    <div><strong>Mobile:</strong> ${val('head_mobile')}</div>
                    <div><strong>WhatsApp:</strong> ${val('head_whatsapp')}</div>
                    <div><strong>Company Email:</strong> ${val('head_company_email')}</div>
                    <div><strong>Personal Email:</strong> ${val('head_personal_email')}</div>
                    <div><strong>Office Phone:</strong> ${val('head_office_phone')}</div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">5. Representation in TalentAP ${repSameAsHead ? '<span style="font-weight:400;color:#9ca3af;">(Same as Company Head)</span>' : ''}</div>
                    <div><strong>Name:</strong> ${val('rep_salutation')} ${val('rep_first_name')} ${val('rep_last_name')}</div>
                    <div><strong>Designation:</strong> ${val('rep_designation')}</div>
                    <div><strong>Mobile:</strong> ${val('rep_mobile')}</div>
                    <div><strong>Company Email:</strong> ${val('rep_company_email')}</div>
                    <div><strong>Personal Email:</strong> ${val('rep_personal_email')}</div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">6. Admin / Office Contact</div>
                    <div><strong>Name:</strong> ${val('admin_salutation')} ${val('admin_first_name')} ${val('admin_last_name')}</div>
                    <div><strong>Designation:</strong> ${val('admin_designation')}</div>
                    <div><strong>Mobile:</strong> ${val('admin_mobile')}</div>
                    <div><strong>WhatsApp:</strong> ${val('admin_whatsapp')}</div>
                    <div><strong>Company Email:</strong> ${val('admin_company_email')}</div>
                    <div><strong>Personal Email:</strong> ${val('admin_personal_email')}</div>
                    <div><strong>Office Phone:</strong> ${val('admin_office_phone')}</div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">7. Social Media</div>
                    <div><strong>LinkedIn:</strong> ${val('startup_linkedin')}</div>
                    <div><strong>Twitter/X:</strong> ${val('startup_twitter')}</div>
                    <div><strong>Facebook:</strong> ${val('startup_facebook')}</div>
                    <div><strong>Instagram:</strong> ${val('startup_instagram')}</div>

                    <div style="grid-column:span 2;margin-top:8px;background:#f3f4f6;padding:10px;border-radius:8px;">
                        <strong>About Startup:</strong><br>
                        <div style="margin-top:5px;white-space:pre-wrap;line-height:1.6;">${val('startup_description')}</div>
                    </div>
                </div>`;

            } else {
                // Institution (param 15 & 16)
                const branches   = Array.from(form.querySelectorAll('input[name="branches[]"]:checked')).map(cb => cb.value);
                const affilUniv  = val('affiliated_university') === 'Other' ? val('affiliated_university_other') : val('affiliated_university');
                html = `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:0.85rem;">
                    <div style="grid-column:span 2;text-align:center;padding:10px;border:1px dashed #ddd;border-radius:8px;margin-bottom:8px;">
                        <img src="${logoImage && logoImage.src ? logoImage.src : ''}"
                            style="max-height:80px;display:${logoImage && logoImage.src && logoImage.src.startsWith('data:') ? 'block' : 'none'};margin:0 auto;">
                        ${(!logoImage || !logoImage.src || !logoImage.src.startsWith('data:'))
                            ? '<div style="color:#9ca3af;">No logo uploaded</div>' : ''}
                    </div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;padding-bottom:6px;">Institution Details</div>
                    <div><strong>Membership:</strong> ${membershipName}</div>
                    <div><strong>Category:</strong> ${val('inst_category')}</div>
                    <div style="grid-column:span 2;"><strong>Institution:</strong> ${val('institution_name')}</div>
                    <div style="grid-column:span 2;"><strong>Branches:</strong> ${branches.join(', ') || 'None'}</div>
                    <div style="grid-column:span 2;"><strong>Affiliated University:</strong> ${affilUniv}</div>
                    <div><strong>Code:</strong> ${val('institution_code')}</div>
                    <div><strong>Location:</strong> ${val('location')}</div>
                    <div><strong>Pincode:</strong> ${val('pincode')}</div>
                    <div style="grid-column:span 2;"><strong>Address:</strong> ${val('address')}</div>
                    <div style="grid-column:span 2;"><strong>Website:</strong> ${val('website')}</div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">Official Coordinates</div>
                    <div><strong>Contact Name:</strong> ${val('official_contact_name')}</div>
                    <div><strong>Designation:</strong> ${val('official_contact_desig')}</div>
                    <div><strong>Email:</strong> ${val('official_email')}</div>
                    <div><strong>Mobile:</strong> ${val('official_mobile')}</div>
                    <div><strong>WhatsApp:</strong> ${val('official_whatsapp')}</div>
                    <div><strong>Phone:</strong> ${val('official_phone')}</div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">Principal (POC)</div>
                    <div><strong>Name:</strong> ${val('poc_principal_name')}</div>
                    <div><strong>Designation:</strong> ${val('poc_principal_desig')}</div>
                    <div><strong>Email:</strong> ${val('poc_principal_email')}</div>
                    <div><strong>Mobile:</strong> ${val('poc_principal_mobile')}</div>
                    <div><strong>WhatsApp:</strong> ${val('poc_principal_whatsapp')}</div>
                    <div><strong>Phone:</strong> ${val('poc_principal_phone')}</div>

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">TPO</div>
                    <div><strong>Name:</strong> ${val('poc_tpo_name')}</div>
                    <div><strong>Designation:</strong> ${val('poc_tpo_desig')}</div>
                    <div><strong>Email:</strong> ${val('poc_tpo_email')}</div>
                    <div><strong>Mobile:</strong> ${val('poc_tpo_mobile')}</div>
                    <div><strong>WhatsApp:</strong> ${val('poc_tpo_whatsapp')}</div>
                    <div><strong>Phone:</strong> ${val('poc_tpo_phone')}</div>

                    

                    <div style="grid-column:span 2;color:#6B21A8;font-weight:700;border-bottom:1px solid #eee;margin-top:6px;padding-bottom:6px;">Social Media</div>
                    <div><strong>LinkedIn:</strong> ${val('linkedin')}</div>
                    <div><strong>Facebook:</strong> ${val('facebook')}</div>
                    <div><strong>Instagram:</strong> ${val('instagram')}</div>
                    <div><strong>Twitter/X:</strong> ${val('twitter')}</div>
                    <div style="grid-column:span 2;"><strong>YouTube:</strong> ${val('youtube')}</div>
                </div>`;
            }
            
             
            previewContent.innerHTML = html;
            form.style.display = 'none';
            previewModal.style.display = 'block';
//             console.log('showPreview success: preview panel displayed', {
//                 currentFormMode,
//                 previewModalDisplay: previewModal.style.display,
//                 previewHtmlLength: html.length
//             });
        } catch (error) {
            console.error('showPreview error:', error);
        }
    };

    window.backToForm = function () {
        const errP = document.getElementById('mem-error-panel');
        if (errP) errP.style.display = 'none';
        form.style.display = 'block';
        previewModal.style.display = 'none';
    };

    // ─────────────────────────────────────────────────────────
    // 5. Validation — uses currentFormMode only
    // ─────────────────────────────────────────────────────────
    function setFieldStatus(input, isValid, errorMsg) {
        if (!input) return;
        const parent = input.closest('.mem-form-field') || input.closest('.poc-block');
        if (!parent) return;
        let errorEl = parent.querySelector('.mem-error-text');
        if (!errorEl) {
            errorEl = document.createElement('span');
            errorEl.className = 'mem-error-text';
            parent.appendChild(errorEl);
        }
        if (!isValid) {
            input.classList.add('invalid');
            errorEl.textContent = errorMsg;
            errorEl.classList.add('show');
        } else {
            input.classList.remove('invalid');
            errorEl.classList.remove('show');
        }
    }

    function validateForm() {
        const data = new FormData(form);
        let isValid = true, mandatory = [];

        if (currentFormMode === 'charter') {
            mandatory = [
                { name: 'salutation',       label: 'Salutation' },
                { name: 'first_name',        label: 'First Name' },
                { name: 'last_name',         label: 'Last Name' },
                { name: 'designation',       label: 'Designation' },
                { name: 'company',           label: 'Company' },
                { name: 'email',             label: 'Email' },
                { name: 'mobile',            label: 'Mobile' },
                { name: 'exp_years',         label: 'Experience' },
                { name: 'charter_location',  label: 'Location' },
                { name: 'profile_summary',   label: 'Profile Summary' },
                { name: 'contribution_plan', label: 'Contribution Plan' }
            ];

        } else if (currentFormMode === 'startup') {
            mandatory = [
                { name: 'startup_company_name',    label: 'Company Full Name' },
                { name: 'startup_display_name',    label: 'Company Display Name' },
                { name: 'startup_unique_code',     label: 'Company Unique Code' },
                { name: 'startup_est_year',        label: 'Year of Establishment' },
                { name: 'startup_legal_structure', label: 'Legal Structure' },
                { name: 'startup_website',         label: 'Website' },
                { name: 'startup_total_headcount', label: 'Total Headcount' },
                { name: 'startup_city',            label: 'Nearest City' },
                { name: 'startup_loc_headcount',   label: 'Head Count at this Location' },
                { name: 'startup_address',         label: 'Registered Address' },
                { name: 'startup_key_spec',        label: 'Key Specializations' },
                { name: 'head_salutation',         label: 'Head Salutation' },
                { name: 'head_first_name',         label: 'Head First Name' },
                { name: 'head_last_name',          label: 'Head Last Name' },
                { name: 'head_designation',        label: 'Head Designation' },
                { name: 'head_mobile',             label: 'Head Mobile' },
                { name: 'head_company_email',      label: 'Head Company Email' },
                { name: 'head_personal_email',     label: 'Head Personal Email' },
                { name: 'startup_description',     label: 'Brief Description' }
            ];
            // Business Focus — checkbox group validation (at least one must be checked)
            const focusChecked = form.querySelectorAll('input[name="startup_business_focus[]"]:checked');
            const focusGroup   = form.querySelector('input[name="startup_business_focus[]"]');
            const focusParent  = focusGroup ? focusGroup.closest('.mem-form-field') : null;
            if (focusChecked.length === 0) {
                isValid = false;
                if (focusParent) {
                    let focusErr = focusParent.querySelector('.mem-error-text');
                    if (!focusErr) {
                        focusErr = document.createElement('span');
                        focusErr.className = 'mem-error-text';
                        focusParent.appendChild(focusErr);
                    }
                    focusErr.textContent = 'Business Focus is required — please select at least one';
                    focusErr.classList.add('show');
                    // Highlight all checkboxes in the group
                    form.querySelectorAll('input[name="startup_business_focus[]"]').forEach(cb => cb.classList.add('invalid'));
                }
            } else {
                if (focusParent) {
                    const focusErr = focusParent.querySelector('.mem-error-text');
                    if (focusErr) focusErr.classList.remove('show');
                    form.querySelectorAll('input[name="startup_business_focus[]"]').forEach(cb => cb.classList.remove('invalid'));
                }
            }
            // Rep fields only if "Same as Head" is NOT checked
            if (!$('#rep-same-as-head').is(':checked')) {
                mandatory.push(
                    { name: 'rep_first_name',    label: 'Rep First Name' },
                    { name: 'rep_last_name',     label: 'Rep Last Name' },
                    { name: 'rep_designation',   label: 'Rep Designation' },
                    { name: 'rep_mobile',        label: 'Rep Mobile' },
                    { name: 'rep_company_email', label: 'Rep Company Email' },
                    { name: 'rep_personal_email', label: 'Rep Personal Email' }
                );
            }

        } else {
            // Institution
            mandatory = [
                { name: 'membership_category_id', label: 'Membership Category' },
//                 { name: 'institution_name',        label: 'Institution Name' },
				{name: 'institution_name',label: Shortcode === 'GRPC'? 'Group Name': 'Institution Name'},
                { name: 'institution_code',        label: 'Institution Code' },
                { name: 'inst_category',           label: 'Institution Category' },
                { name: 'location',                label: 'Location' },
                { name: 'pincode',                 label: 'Pincode' },
                { name: 'address',                 label: 'Address' },
                { name: 'official_contact_name',   label: 'Official Contact Name' },
                { name: 'official_contact_desig',  label: 'Official Designation' },
                { name: 'official_email',          label: 'Official Email' },
                { name: 'official_mobile',         label: 'Official Mobile' },
                { name: 'poc_principal_name',      label: 'Principal Name' },
                { name: 'poc_principal_desig',     label: 'Principal Designation' },
                { name: 'poc_principal_email',     label: 'Principal Email' },
                { name: 'poc_principal_mobile',    label: 'Principal Mobile' },
                { name: 'poc_tpo_name',            label: 'TPO Name' },
                { name: 'poc_tpo_desig',           label: 'TPO Designation' },
                { name: 'poc_tpo_email',           label: 'TPO Email' },
                { name: 'poc_tpo_mobile',          label: 'TPO Mobile' }
                
            ];
            if (data.get('inst_category') === 'Affiliated College') {
                const univSelect = form.querySelector('#mem-affil-univ');
                mandatory.push(univSelect && univSelect.value === 'Other'
                    ? { name: 'affiliated_university_other', label: 'University Name' }
                    : { name: 'affiliated_university',       label: 'Affiliated University' }
                );
            }
        }

        // Required field check
        const invalidFields = [];
        mandatory.forEach(field => {
            const input = form.querySelector(`[name="${field.name}"]`);
            const value = data.get(field.name);
            if ((!value || !value.trim()) && input && !input.disabled) {
                setFieldStatus(input, false, `${field.label} is required`);
                isValid = false;
                invalidFields.push(field.name);
            } else if (input) {
                setFieldStatus(input, true);
            }
        });

        if (!isValid) {
            console.warn('validateForm: missing required fields', invalidFields, { currentFormMode, mandatoryCount: mandatory.length });
        }

        // Email format
        const emailRegex  = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const emailFields = currentFormMode === 'charter'
            ? ['email']
            : currentFormMode === 'startup'
                ? ['head_company_email', 'head_personal_email', 'rep_company_email', 'rep_personal_email', 'admin_company_email']
                : ['official_email', 'poc_principal_email', 'poc_tpo_email', 'poc_acc_email'];

        emailFields.forEach(name => {
            const input = form.querySelector(`[name="${name}"]`);
            if (input && input.value.trim() && !emailRegex.test(input.value.trim())) {
                setFieldStatus(input, false, "Invalid email format");
                isValid = false;
            }
        });

        // Pincode — institution only
        if (currentFormMode === 'institution') {
            const pinInput = form.querySelector('[name="pincode"]');
            if (pinInput && pinInput.value.trim() && !/^\d{6}$/.test(pinInput.value.trim())) {
                setFieldStatus(pinInput, false, "Pincode must be exactly 6 digits");
                isValid = false;
            }
        }

        // Social URL validation — per mode
        const socialsMap = {
            charter:     [{ name: 'linkedin_url',      domains: ['linkedin.com'] }],
            startup:     [
                { name: 'startup_linkedin',  domains: ['linkedin.com'] },
                { name: 'startup_facebook',  domains: ['facebook.com'] },
                { name: 'startup_twitter',   domains: ['twitter.com', 'x.com'] },
                { name: 'startup_instagram', domains: ['instagram.com'] }
            ],
            institution: [
                { name: 'linkedin',   domains: ['linkedin.com'] },
                { name: 'facebook',   domains: ['facebook.com'] },
                { name: 'twitter',    domains: ['twitter.com', 'x.com'] },
                { name: 'instagram',  domains: ['instagram.com'] },
                { name: 'youtube',    domains: ['youtube.com'] }
            ]
        };
        (socialsMap[currentFormMode] || []).forEach(s => {
            const input = form.querySelector(`[name="${s.name}"]`);
            let v = input ? input.value.trim() : '';
            if (v) {
                try {
                    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
                    const hostname = new URL(v).hostname.toLowerCase();
                    if (!s.domains.some(d => hostname === d || hostname.endsWith('.' + d))) throw new Error();
                    if (input) setFieldStatus(input, true, '');
                } catch (e) {
                    if (input) { setFieldStatus(input, false, `Please enter a valid ${s.domains[0]} URL`); isValid = false; }
                }
            }
        });
        // Mobile number — exactly 10 digits for all tel fields that have a value
        const mobileFields = currentFormMode === 'charter'
            ? ['mobile']
            : currentFormMode === 'startup'
                ? ['head_mobile', 'rep_mobile', 'admin_mobile']
                : ['official_mobile', 'poc_principal_mobile', 'poc_tpo_mobile', 'poc_acc_mobile'];

        mobileFields.forEach(function (name) {
            const input = form.querySelector(`[name="${name}"]`);
            if (input) {
                const v = input.value.trim();
                if (v.length > 0 && v.length < 10) {
                    setFieldStatus(input, false, 'Must be exactly 10 digits');
                    isValid = false;
                } else if (v.length === 10) {
                    setFieldStatus(input, true);
                }
            }
        });

        return isValid;
    }

    // ─────────────────────────────────────────────────────────
    // 6. Submit — uses currentFormMode only
    // ─────────────────────────────────────────────────────────
    window.submitMemForm = function () {
        //console.log('submitMemForm start', { currentFormMode, isSubmitting });
        //const confirmBtn = document.getElementById('mem-confirm-btn');
        // const confirmBtn = previewModal.querySelector('.mem-preview-btn:last-child');
        // showSpinner('Submitting Application...');

        // confirmBtn.disabled = true;
        // confirmBtn.innerHTML = 'Submitting...';
        // if (typeof ajaxindicatorstart === 'function') ajaxindicatorstart('Submitting...');

        // const resetBtn = () => {
        //     confirmBtn.disabled = false;
        //     confirmBtn.innerHTML = 'Confirm & Submit';
        //     if (typeof ajaxindicatorstop === 'function') ajaxindicatorstop();
        // };
        if (isSubmitting) return;
        isSubmitting = true;

        const confirmBtn = document.getElementById('mem-confirm-btn');
        if (!confirmBtn) { isSubmitting = false; return; }

        showSpinner('Submitting Application...');
        confirmBtn.disabled  = true;
        confirmBtn.innerHTML = 'Submitting...';
        if (typeof ajaxindicatorstart === 'function') ajaxindicatorstart('Submitting...');

        const resetBtn = () => {
            isSubmitting            = false;
            confirmBtn.disabled     = false;
            confirmBtn.innerHTML    = 'Confirm &amp; Submit';
            if (typeof ajaxindicatorstop === 'function') ajaxindicatorstop();
        };


        const executePost = async (logoBase64, logoExt) => {
            let userIP = "0.0.0.0";
            try {
                const r = await $.getJSON('https://api.ipify.org?format=json&t=' + Date.now());
                userIP = r.ip;
            } catch (e) { userIP = "Lookup Failed"; }

            const fd = new FormData(form);

            const isCharter = (currentFormMode === 'charter');
            const isStartup = (currentFormMode === 'startup');

            // Both Charter (21) and Startup (22) return mmbt_shortcode = "ORGN"
            const shortCode = selectedMembershipData ? (selectedMembershipData.mmbt_shortcode || '') : '';
            const isOrg     = (shortCode === 'ORGN' || shortCode === 'CMPN');

            // Institution-only helpers
            const branchesArray = Array.from(form.querySelectorAll('input[name="branches[]"]:checked')).map(cb => cb.value);
            const catType       = fd.get('inst_category');
            const categoryEnum  = catType === 'University' ? 'UNIV' : (catType === 'Affiliated College' ? 'AFFL' : 'AUTO');
            const univValue     = fd.get('affiliated_university') === 'Other'
                ? fd.get('affiliated_university_other')
                : fd.get('affiliated_university');

            // Base payload
            let p = {
                "mbrq_mbty_id":   selectedMembershipData ? selectedMembershipData.mbty_id        : null,
                "mbrq_mmbt_id":   selectedMembershipData ? selectedMembershipData.mmbt_id        : null,
                "mbrq_mbti_id":   selectedMembershipData ? selectedMembershipData.mbti_id        : null,
                "mbrq_mbty_name": selectedMembershipData ? selectedMembershipData.mbty_name      : null,
                "mbty_shortcode": selectedMembershipData ? selectedMembershipData.mbty_shortcode : null,
                "regn_os_env":    navigator.platform || 'Unknown',
                "regn_browser": (() => {
                    const ua = navigator.userAgent;
                    if (ua.includes("Edg"))     return "Edge";
                    if (ua.includes("Chrome"))  return "Chrome";
                    if (ua.includes("Firefox")) return "Firefox";
                    if (ua.includes("Safari"))  return "Safari";
                    return "Unknown";
                })(),
                "regn_devicetype":      getDeviceType(),
                "regn_ipaddr":          userIP,
                "mandatory_documents":  [],
                "additionalparameters": []
            };

            // ══ CHARTER ══════════════════════════════════════
            if (isCharter) {
                p["mbrq_location"]        = fd.get('charter_location') || "";
                p["mbrq_desc"]            = fd.get('profile_summary')  || "";
                p["mbrq_eyear"] = String(fd.get('exp_years') || "");
                p["tmrsu_social_network"] = 'LN';
                p["tmrsu_sn_url"]         = fd.get('linkedin_url')     || "";
                p["mbrq_logo"]           = "";
                p["mral_locn_address"]   = fd.get('charter_location') || "";
                p["mral_locn_id"]        = "";


                p["mrcd_contact_type"]        = 'HEAD';
                p["mrcd_contact_title"]       = fd.get('salutation')  || "";
                p["mrcd_contact_fname"]       = fd.get('first_name')  || "";
                p["mrcd_contact_lname"]       = fd.get('last_name')   || "";
                p["mrcd_contact_desg"]        = fd.get('designation') || "";
                p["mrcd_jbrl_id"]             = 10;
                p["mrcd_contact_mobile"]      = fd.get('mobile')      || "";
                p["mrcd_contact_jobrolename"] = fd.get('designation') || "";
                p["mrcd_contact_offemail"]    = fd.get('email')       || "";
                p["mrcd_contact_pemaill"]     = fd.get('email')       || "";
                p["mrcd_contact_offno"]       = fd.get('mobile')      || "";
                p["mrcd_distribution"]        = 'I';
                p["mrcd_wtapp_mobile"]        = fd.get('mobile')      || "";

                // Charter has mmbt_shortcode ORGN → ombr_* required
                p["ombr_cmp_fullname"] = fd.get('company')          || "";
                p["ombr_cmp_dname"]    = fd.get('company')          || "";
                p["ombr_ccode"]        = "";
                p["ombr_logo"]         = "";
                p["ombr_desc"]            = fd.get('contribution_plan')           || "";
                p["extn_ombr_logo"]    = "";
                p["ombr_address"]      = fd.get('charter_location') || "";
                p["ombr_hq_city"]      = fd.get('charter_location') || "";
                p["ombr_hq_state"]     = 'India';
                p["ombr_hq_cntry"]     = 'India';

                

            // ══ STARTUP ══════════════════════════════════════
            } else if (isStartup) {
                const focusArray        = Array.from(form.querySelectorAll('input[name="startup_business_focus[]"]:checked')).map(cb => cb.value);
                const affiliationsArray = Array.from(form.querySelectorAll('input[name="startup_affiliations[]"]:checked')).map(cb => cb.value);
                const estDateCombined   = (fd.get('startup_est_year') || "") + (fd.get('startup_est_month') || "");

                p["mbrq_cmp_fullname"]   = fd.get('startup_company_name')  || "";
                p["mbrq_website"]        = fd.get('startup_website')        || "";
                p["mbrq_location"]       = fd.get('startup_address')        || "";
                p["mbrq_initial_classification_category"] = 'UNKNOWN';
                p["mbrq_logo"]           = logoBase64 || "";
                p["extn"]                = logoExt    || "";
                p["mbrq_desc"]           = fd.get('startup_description')    || "";
                p["mbrf_bofocus"]        = "";
                p["mbrf_bfocus"]         = focusArray;
                p["mbrf_key_areas"]      = fd.get('startup_key_spec')       || "";
                p["mbrq_eyear"]          = estDateCombined;
                p["mrqa_affiliation"]    = affiliationsArray.join(', ');
                p["mral_locn_id"]        = fd.get('startup_city')           || "";
                p["mral_locn_address"]   = fd.get('startup_address')        || "";
                p["mral_locn_headcount"] = fd.get('startup_loc_headcount')  || "";

                // HEAD
                p["mrcd_contact_type"]        = 'HEAD';
                p["mrcd_contact_title"]       = fd.get('head_salutation')     || "";
                p["mrcd_contact_fname"]       = fd.get('head_first_name')     || "";
                p["mrcd_contact_lname"]       = fd.get('head_last_name')      || "";
                p["mrcd_contact_desg"]        = fd.get('head_designation')    || "";
                p["mrcd_jbrl_id"]             = 10;
                p["mrcd_contact_mobile"]      = fd.get('head_mobile')         || "";
                p["mrcd_contact_jobrolename"] = fd.get('head_designation')    || "";
                p["mrcd_contact_offemail"]    = fd.get('head_company_email')  || "";
                p["mrcd_contact_pemaill"]     = fd.get('head_personal_email') || "";
                p["mrcd_contact_offno"]       = fd.get('head_office_phone')   || "";
                p["mrcd_distribution"]        = 'I';
                p["mrcd_wtapp_mobile"]        = fd.get('head_whatsapp')       || "";

                // OFCT (Admin)
                p["ofct_contact_type"]         = 'OFCT';
                p["ofct_contact_title"]        = fd.get('admin_salutation')     || "";
                p["ofct_contact_fname"]        = fd.get('admin_first_name')     || "";
                p["ofct_contact_lname"]        = fd.get('admin_last_name')      || "";
                p["ofct_jbrl_id"]              = 10;
                p["ofct_contact_desg"]         = fd.get('admin_designation')    || "";
                p["ofct_contact_mob"]          = fd.get('admin_mobile')         || "";
                p["ofct_contact_jobrolename"]  = fd.get('admin_designation')    || "";
                p["ofct_contact_companyemail"] = fd.get('admin_company_email')  || "";
                p["ofct_contact_pemaill"]      = fd.get('admin_personal_email') || "";
                p["ofct_contact_phone"]        = fd.get('admin_office_phone')   || "";
                p["ofct_distribution"]         = 'I';
                p["ofct_contact_mobile"]       = fd.get('admin_mobile')         || "";
                p["ofct_contact_offemail"]     = fd.get('admin_company_email')  || "";
                p["ofct_contact_offno"]        = fd.get('admin_office_phone')   || "";
                p["ofct_wtapp_mobile"]         = fd.get('admin_whatsapp')       || "";

                // REPR → acc_ keys
                p["acc_contact_type"]          = 'REPR';
                p["acc_contact_title"]         = fd.get('rep_salutation')     || "";
                p["acc_contact_fname"]         = fd.get('rep_first_name')     || "";
                p["acc_contact_lname"]         = fd.get('rep_last_name')      || "";
                p["acc_jbrl_id"]               = 10;
                p["acc_contact_desg"]          = fd.get('rep_designation')    || "";
                p["acc_contact_mob"]           = fd.get('rep_mobile')         || "";
                p["acc_contact_jobrolename"]   = fd.get('rep_designation')    || "";
                p["acc_contact_companyemail"]  = fd.get('rep_company_email')  || "";
                p["acc_contact_pemaill"]       = fd.get('rep_personal_email') || "";
                p["acc_contact_phone"]         = fd.get('rep_mobile')         || "";
                p["acc_distribution"]          = 'I';
                p["acc_contact_mobile"]        = fd.get('rep_mobile')         || "";
                p["acc_contact_offemail"]      = fd.get('rep_company_email')  || "";
                p["acc_contact_offno"]         = fd.get('rep_mobile')         || "";
                p["acc_wtapp_mobile"]          = fd.get('rep_mobile')         || "";

                // ADOF → tpo_ keys
                p["tpo_contact_type"]          = 'ADOF';
                p["tpo_contact_title"]         = fd.get('admin_salutation')    || "";
                p["tpo_contact_fname"]         = fd.get('admin_first_name')    || "";
                p["tpo_contact_lname"]         = fd.get('admin_last_name')     || "";
                p["tpo_contact_desg"]          = fd.get('admin_designation')   || "";
                p["tpo_contact_mob"]           = fd.get('admin_mobile')        || "";
                p["tpo_contact_jobrolename"]   = fd.get('admin_designation')   || "";
                p["tpo_contact_companyemail"]  = fd.get('admin_company_email') || "";
                p["tpo_contact_pemaill"]       = fd.get('admin_personal_email')|| "";
                p["tpo_contact_phone"]         = fd.get('admin_office_phone')  || "";
                p["tpo_distribution"]          = 'I';
				p["tpo_jbrl_id"]               = 10;
                p["tpo_contact_mobile"]        = fd.get('admin_mobile')        || "";
                p["tpo_contact_offemail"]      = fd.get('admin_company_email') || "";
                p["tpo_contact_offno"]         = fd.get('admin_office_phone')  || "";
                p["tpo_wtapp_mobile"]          = fd.get('admin_whatsapp')      || "";

                // Social media
                p["mrsu_social_network"]  = 'FB'; p["mrsu_sn_url"]  = fd.get('startup_facebook')  || "";
                p["smrsu_social_network"] = 'TW'; p["smrsu_sn_url"] = fd.get('startup_twitter')   || "";
                p["tmrsu_social_network"] = 'LN'; p["tmrsu_sn_url"] = fd.get('startup_linkedin')  || "";
                p["ymrsu_social_network"] = 'YT'; p["ymrsu_sn_url"] = "";
                p["imrsu_social_network"] = 'IN'; p["imrsu_sn_url"] = fd.get('startup_instagram') || "";

                // Startup has mmbt_shortcode ORGN → ombr_* always required
                p["ombr_cmp_fullname"]    = fd.get('startup_company_name')          || "";
                p["ombr_cmp_dname"]       = fd.get('startup_display_name')          || "";
                p["ombr_ccode"]           = fd.get('startup_unique_code')           || "";
                p["ombr_logo"]            = logoBase64 || "";
                p["extn_ombr_logo"]       = logoExt    || "";
                p["ombr_address"]         = fd.get('startup_address')               || "";
                p["ombr_hq_city"]         = fd.get('startup_city')                  || "";
                p["ombr_hq_state"]        = 'AP';
                p["ombr_hq_cntry"]        = 'India';
                p["ombr_fsubsidary"]      = fd.get('startup_foreign_subsidiary')    || "No";
                p["ombr_head_count"]      = fd.get('startup_loc_headcount')         || "";
                p["ombr_revenue"]         = fd.get('startup_revenue')               || "";
                p["ombr_desc"]            = fd.get('startup_description')           || "";
                p["ombr_legal_structure"] = fd.get('startup_legal_structure')       || "";
                p["ombr_associated_incubation_Center"] = fd.get('startup_incubation_center') || "";

                

            // ══ INSTITUTION ══════════════════════════════════
            } else {
                p["mbrq_website"]        = fd.get('website')  || "";
                p["mbrq_location"]       = fd.get('location') || "";
                p["mbrq_initial_classification_category"] = 'UNKNOWN';
                p["mbrq_logo"]           = logoBase64 || "";
                p["extn"]                = logoExt    || "";
                p["mbrq_desc"]           = "";
                p["mbrf_bofocus"]        = "";
//                 p["mbrf_bfocus"]         = branchesArray;
                p["mbrf_key_areas"]      = "";
                p["mrqa_affiliation"]    = univValue || "";
                p["mral_locn_id"]        = "";
                p["mral_locn_address"]   = fd.get('address') || "";
                p["mral_locn_headcount"] = "";

                p["ofct_contact_type"]         = 'OFCT';
                p["ofct_contact_title"]        = '';
                p["ofct_contact_fname"]        = fd.get('official_contact_name')  || '';
                p["ofct_contact_lname"]        = '';
                p["ofct_jbrl_id"]              = 10;
                p["ofct_contact_desg"]         = fd.get('official_contact_desig') || '';
                p["ofct_contact_mob"]          = fd.get('official_mobile')        || '';
                p["ofct_contact_jobrolename"]  = fd.get('official_contact_desig') || '';
                p["ofct_contact_companyemail"] = '';
                p["ofct_contact_pemaill"]      = '';
                p["ofct_contact_phone"]        = fd.get('official_phone')         || '';
                p["ofct_distribution"]         = 'I';
                p["ofct_contact_mobile"]       = fd.get('official_mobile')        || '';
                p["ofct_contact_offemail"]     = fd.get('official_email')         || '';
                p["ofct_contact_offno"]        = fd.get('official_phone')         || '';
                p["ofct_wtapp_mobile"]         = fd.get('official_whatsapp')      || '';

                p["mrcd_contact_type"]         = 'HEAD';
                p["mrcd_contact_title"]        = '';
                p["mrcd_contact_fname"]        = fd.get('poc_principal_name')     || '';
                p["mrcd_contact_lname"]        = '';
                p["mrcd_contact_desg"]         = fd.get('poc_principal_desig')    || '';
                p["mrcd_jbrl_id"]              = 10;
                p["mrcd_contact_mobile"]       = fd.get('poc_principal_mobile')   || '';
                p["mrcd_contact_jobrolename"]  = fd.get('poc_principal_desig')    || '';
                p["mrcd_contact_offemail"]     = fd.get('poc_principal_email')    || '';
                p["mrcd_contact_pemaill"]      = fd.get('poc_principal_email')    || '';
                p["mrcd_contact_offno"]        = fd.get('poc_principal_phone')    || '';
                p["mrcd_distribution"]         = 'I';
                p["mrcd_wtapp_mobile"]         = fd.get('poc_principal_whatsapp') || '';

                // p["acc_contact_type"]          = 'ACCO';
                p["acc_contact_title"]         = '';
                p["acc_contact_fname"]         = fd.get('poc_acc_name')     || '';
                p["acc_contact_lname"]         = '';
                p["acc_jbrl_id"]               = 10;
                p["acc_contact_desg"]          = fd.get('poc_acc_desig')    || '';
                p["acc_contact_mob"]           = fd.get('poc_acc_mobile')   || '';
                p["acc_contact_jobrolename"]   = fd.get('poc_acc_desig')    || '';
                p["acc_contact_companyemail"]  = fd.get('poc_acc_email')    || '';
                p["acc_contact_pemaill"]       = fd.get('poc_acc_email')    || '';
                p["acc_contact_phone"]         = fd.get('poc_acc_phone')    || '';
                p["acc_distribution"]          = 'I';
                p["acc_contact_mobile"]        = fd.get('poc_acc_mobile')   || '';
                p["acc_contact_offemail"]      = fd.get('poc_acc_email')    || '';
                p["acc_contact_offno"]         = fd.get('poc_acc_phone')    || '';
                p["acc_wtapp_mobile"]          = fd.get('poc_acc_whatsapp') || '';

                p["tpo_contact_type"]          = 'OFFI';
                p["tpo_contact_title"]         = '';
                p["tpo_contact_fname"]         = fd.get('poc_tpo_name')     || '';
                p["tpo_contact_lname"]         = '';
                p["tpo_jbrl_id"]               = 10;
                p["tpo_contact_desg"]          = fd.get('poc_tpo_desig')    || '';
                p["tpo_contact_mob"]           = fd.get('poc_tpo_mobile')   || '';
                p["tpo_contact_jobrolename"]   = fd.get('poc_tpo_desig')    || '';
                p["tpo_contact_companyemail"]  = fd.get('poc_tpo_email')    || '';
                p["tpo_contact_pemaill"]       = fd.get('poc_tpo_email')    || '';
                p["tpo_contact_phone"]         = fd.get('poc_tpo_phone')    || '';
                p["tpo_distribution"]          = 'I';
                p["tpo_contact_mobile"]        = fd.get('poc_tpo_mobile')   || '';
                p["tpo_contact_offemail"]      = fd.get('poc_tpo_email')    || '';
                p["tpo_contact_offno"]         = fd.get('poc_tpo_phone')    || '';
                p["tpo_wtapp_mobile"]          = fd.get('poc_tpo_whatsapp') || '';

                p["mrsu_social_network"]  = 'FB'; p["mrsu_sn_url"]  = fd.get('facebook')  || '';
                p["smrsu_social_network"] = 'TW'; p["smrsu_sn_url"] = fd.get('twitter')   || '';
                p["tmrsu_social_network"] = 'LN'; p["tmrsu_sn_url"] = fd.get('linkedin')  || '';
                p["ymrsu_social_network"] = 'YT'; p["ymrsu_sn_url"] = fd.get('youtube')   || '';
                p["imrsu_social_network"] = 'IN'; p["imrsu_sn_url"] = fd.get('instagram') || '';

                if (isOrg) {
                    p["ombr_institution_category"]  = categoryEnum;
                    p["ombr_affiliated_university"] = univValue || '';
                    p["ombr_branches"]              = branchesArray;
                    p["ombr_cmp_fullname"]          = fd.get('institution_name') || "";
                    p["ombr_cmp_dname"]             = fd.get('institution_name') || "";
                    p["ombr_ccode"]                 = fd.get('institution_code') || "";
                    p["ombr_logo"]                  = logoBase64 || "";
                    p["extn_ombr_logo"]             = logoExt    || "";
                    p["ombr_address"]               = fd.get('address')   || "";
                    p["ombr_pincode"]               = fd.get('pincode')   || "";
                    p["ombr_hq_city"]               = fd.get('location')  || "";
                    p["ombr_hq_state"]              = 'India';
                    p["ombr_hq_cntry"]              = 'India';
                } else {
                    p["imbr_institution_category"]  = categoryEnum;
                    p["imbr_affiliated_university"] = univValue || '';
                    p["imbr_branches"]              = branchesArray;
                    p["imbr_firstname"]             = fd.get('poc_principal_name') || "";
                    p["imbr_lastname"]              = '';
                    p["imbr_dname"]                 = fd.get('institution_name')   || "";
                    p["imbr_cmpname"]               = fd.get('institution_name')   || "";
                    p["imbr_city"]                  = fd.get('location')           || "";
                    p["imbr_pincode"]               = fd.get('pincode')            || "";
                    p["imbr_state"]                 = 'India';
                    p["imbr_country"]               = 'India';
                    p["imbr_display_profile"]       = logoBase64 || "";
                    p["extn_imbr_display_profile"]  = logoExt    || "";
                    p["imbr_job_role"]              = fd.get('poc_principal_desig') || "";
                }
            }

            $.ajax({
                url: backendurl + '/admin/addmemberrequest',
                type: 'POST',
                data: JSON.stringify(p),
                contentType: 'application/json',
                dataType: 'json',
                success: function (res) {
                    hideSpinner();
                    if (typeof ajaxindicatorstop === 'function') ajaxindicatorstop();
                    if (res.status === true) {
                        previewModal.style.display = 'none';
                        const ep = document.getElementById('mem-error-panel');
                        if (ep) ep.style.display = 'none';
                        successPanel.style.display = 'block';
                    } else {
                        window.showErrorPanel(res.message);
                        resetBtn();
                    }
                },
                error: function (xhr) {
                    hideSpinner();
                    if (typeof ajaxindicatorstop === 'function') ajaxindicatorstop();
                    window.showErrorPanel(xhr.responseJSON ? xhr.responseJSON.message : "Network error. Please try again.");
                    resetBtn();
                }
            });
        }; // end executePost

        // Pick the correct logo input per form mode
        if (currentFormMode === 'startup') {
            const startupLogoInput = document.getElementById('startup-logo-file');
            const sf = startupLogoInput ? startupLogoInput.files[0] : null;
            if (sf) {
                const reader = new FileReader();
                reader.onload = (e) => executePost(e.target.result.split(',')[1], sf.name.split('.').pop());
                reader.readAsDataURL(sf);
            } else {
                executePost('', '');
            }
        } else {
            // Charter and Institution both use #mem-logo
            const lf = logoInput ? logoInput.files[0] : null;
            if (lf) {
                const reader = new FileReader();
                reader.onload = (e) => executePost(e.target.result.split(',')[1], lf.name.split('.').pop());
                reader.readAsDataURL(lf);
            } else {
                executePost('', '');
            }
        }
    };

    // ─────────────────────────────────────────────────────────
    // 7. DOM-ready bindings
    // ─────────────────────────────────────────────────────────
    $(document).ready(function () {
        loadMembershipCategories();

        $(membershipCategorySelect).on('change', function () {
            fetchDetailedTierData($(this).val());
        });

        // Numeric-only for tel/pincode inputs
        // $(document).on('input', 'input[type="tel"], input[name="pincode"]', function () {
        //     this.value = this.value.replace(/\D/g, '').substring(0, this.name === 'pincode' ? 6 : 10);
        // });
        // Numeric-only + length enforcement for tel/pincode inputs
        $(document).on('input', 'input[type="tel"], input[name="pincode"]', function () {
            this.value = this.value.replace(/\D/g, '').substring(0, this.name === 'pincode' ? 6 : 10);
        });

        // Enforce minlength=10 on blur for all mobile fields
        $(document).on('blur', 'input[type="tel"]', function () {
            const val = this.value.trim();
            if (val.length > 0 && val.length < 10) {
                this.classList.add('invalid');
                // Find or create error element
                const parent = this.closest('.mem-form-field') || this.closest('.poc-block');
                if (parent) {
                    let errEl = parent.querySelector('.mem-error-text');
                    if (!errEl) {
                        errEl = document.createElement('span');
                        errEl.className = 'mem-error-text';
                        parent.appendChild(errEl);
                    }
                    errEl.textContent = 'Must be exactly 10 digits';
                    errEl.classList.add('show');
                }
            } else if (val.length === 10 || val.length === 0) {
                this.classList.remove('invalid');
                const parent = this.closest('.mem-form-field') || this.closest('.poc-block');
                if (parent) {
                    const errEl = parent.querySelector('.mem-error-text');
                    if (errEl) errEl.classList.remove('show');
                }
            }
        });

        // Name fields — no digits
        ['poc_principal_name', 'poc_tpo_name', 'poc_acc_name', 'official_contact_name'].forEach(name => {
            $(document).on('input', `input[name="${name}"]`, function () {
                this.value = this.value.replace(/\d/g, '');
            });
        });

        // WhatsApp sync helpers
        const syncWA = (mob, wa, cb) => {
            $(document).on('change', `#${cb}`, function () {
                if (this.checked) $(`input[name="${wa}"]`).val($(`input[name="${mob}"]`).val());
            });
            $(document).on('input', `input[name="${mob}"]`, function () {
                if ($(`#${cb}`).is(':checked')) $(`input[name="${wa}"]`).val($(this).val());
            });
        };
        syncWA('poc_principal_mobile', 'poc_principal_whatsapp', 'same-as-mobile');
        syncWA('poc_tpo_mobile',       'poc_tpo_whatsapp',       'same-as-mobile-tpo');
        syncWA('poc_acc_mobile',       'poc_acc_whatsapp',       'same-as-mobile-acc');
        syncWA('official_mobile',      'official_whatsapp',      'same-as-mobile-off');

        // Institution code — uppercase alphanumeric
        $(document).on('input', 'input[name="institution_code"]', function () {
            this.value = this.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').substring(0, 10);
        });

        // Affiliated university "Other" toggle
        $(document).on('change', '#mem-affil-univ', function () {
            const otherInput = $('#mem-affil-univ-other');
            $(this).val() === 'Other'
                ? otherInput.fadeIn().attr('required', true)
                : otherInput.hide().val('').attr('required', false);
        });

        // Institution category toggle
        $('input[name="inst_category"]').on('change', function () {
            const isAffiliated = (this.value === 'Affiliated College');
            $('#affil-univ-row').toggle(isAffiliated);
            if (!isAffiliated) { $('#mem-affil-univ').val(''); $('#mem-affil-univ-other').hide().val(''); }
        });

        $('#mem-modal-x').on('click', window.closeMemModal);
    });

    // ─────────────────────────────────────────────────────────
    // 8. Startup helpers
    // ─────────────────────────────────────────────────────────
    window.previewStartupLogo = function (input) {
        if (input.files && input.files[0]) {
            const reader = new FileReader();
            reader.onload = (e) => {
                $('#startup-logo-img').attr('src', e.target.result);
                $('#startup-logo-preview').show();
            };
            reader.readAsDataURL(input.files[0]);
        }
    };

    window.toggleRepSameAsHead = function (cb) {
        if (cb.checked) {
            ['rep_salutation', 'rep_first_name', 'rep_last_name', 'rep_designation',
             'rep_mobile', 'rep_company_email', 'rep_personal_email'].forEach(f => {
                $(`[name="${f}"]`).val($(`[name="${f.replace('rep_', 'head_')}"]`).val());
            });
        }
    };

    window.toggleAdminSameAsHead = function (cb) {
        if (cb.checked) {
            ['admin_salutation', 'admin_first_name', 'admin_last_name',
             'admin_designation', 'admin_mobile', 'admin_company_email'].forEach(f => {
                $(`[name="${f}"]`).val($(`[name="${f.replace('admin_', 'head_')}"]`).val());
            });
        }
    };

})(jQuery);
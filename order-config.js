'use strict';

// Public display settings only. Keep sign-ups active until a real checkout and
// complete batch details have been approved. Never put secrets in this file.
globalThis.ALL_MY_FRIENDS_ORDER = Object.freeze({
  stage: 'signup',
  checkoutUrl: '',
  batchName: '',
  priceLabel: '',
  deliveryLabel: '',
  orderClosesAt: '',
  dispatchEstimate: '',
  arrivalEstimate: '',
  termsUrl: '',
  batchTerms: ''
});

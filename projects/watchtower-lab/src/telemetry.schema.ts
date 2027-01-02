// Every scenario, step, BI event and logger name the lab uses, declared as the
// README tells applications to, so the library's types check them.
declare module '@absaoss-cps/ngx-ui-watchtower' {
  interface UwtScenarioNames {
    'lab-happy-path': true;
    'lab-failure': true;
    'lab-cancel': true;
    'lab-incomplete': true;
    'lab-timeout': true;
    'lab-backdated': true;
    'lab-aggregates': true;
    'lab-http': true;
    'lab-http-error': true;
    'lab-superseded': true;
    'lab-abandoned': true;
    'lab-privacy': true;
    'lab-burst': true;
    'lab-detailed': true;
    'lab-parent': true;
    'lab-child': true;
    'lab-settled': true;
    'lab-crowd': true;
    'lab-long': true;
    'lab-trace-outcome': true;
    'lab-trace-cancel': true;
    'lab-trace-teardown': true;
    'lab-correlated': true;
    // Explore's stories, named as an app would name them.
    checkout: true;
    search: true;
  }
  interface UwtScenarioSteps {
    fetch: true;
    validate: true;
    render: true;
    batch: true;
    'review-cart': true;
    pay: true;
    confirm: true;
    // The scenario run step by step: what its steps suggest.
    'insert-record': true;
    'read-records': true;
    'format-row': true;
  }
  interface UwtBIEventNames {
    lab_button_clicked: true;
    lab_double_fired: true;
    lab_feature_used: true;
    lab_privacy_checked: true;
    lab_burst: true;
    theme_changed: true;
    profile_saved: true;
  }
  interface UwtLoggerNames {
    lab: true;
    noisy: true;
    privacy: true;
    checkout: true;
    profile: true;
  }
}

export {};

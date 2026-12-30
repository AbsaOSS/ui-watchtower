import { bootstrapApplication } from '@angular/platform-browser';
import { FragmentComponent } from './fragment.component';
import { fragmentConfig } from './fragment.config';

/** Angular takes the application's element away with it: this stands in its place. */
function showClosed(): void {
  const note = document.createElement('p');
  note.className = 'lab-closed';
  note.textContent =
    'The embedded application is closed. Reload the page to start it again.';
  note.tabIndex = -1;
  document.querySelector('lab-fragment-root')?.after(note);
  note.focus();
}

/**
 * The lab's fragment: a second app, shown by the shell in a plain iframe and
 * as a Web Fragment. Either way it runs in its own JavaScript realm.
 */
bootstrapApplication(FragmentComponent, fragmentConfig)
  .then((app) => app.onDestroy(showClosed))
  .catch((error: unknown) => console.error(error));

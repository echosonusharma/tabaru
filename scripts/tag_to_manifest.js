/**
 * Automates the version bumping and release process for the extension.
 * 
 * This script ensures that `app/manifest.json` and `package.json`
 * are kept perfectly in sync with the same version.
 * 
 */
import { execSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import semver from 'semver';

const PATH_TO_MANIFEST = './app/manifest.json';
const PATH_TO_PACKAGE = './package.json';
const PATH_TO_WEBSITE = './web/index.html';

(async () => {
  try {
    const manifest = JSON.parse(readFileSync(PATH_TO_MANIFEST, { encoding: 'utf-8' }));
    const currentVersion = manifest.version;

    if (!currentVersion) {
      throw new Error('No version found in manifest.json');
    }

    const bumpType = process.argv[2] || 'patch';
    let newVersion;

    if (['major', 'minor', 'patch', 'prerelease', 'premajor', 'preminor', 'prepatch'].includes(bumpType)) {
      newVersion = semver.inc(currentVersion, bumpType);
    } else if (semver.valid(bumpType)) {
      newVersion = semver.valid(bumpType); // strips leading 'v' so tag isn't 'vv...'
    } else {
      throw new Error(`Invalid version bump type or explicit version: ${bumpType}`);
    }

    if (!newVersion) {
      throw new Error('Failed to determine new version');
    }

    // Guard: new version must be strictly greater than current (no downgrade / re-release)
    if (!semver.gt(newVersion, currentVersion)) {
      throw new Error(`New version ${newVersion} must be greater than current ${currentVersion}`);
    }

    // Guard: tag must not already exist (before any file/git side effects)
    const tagName = `v${newVersion}`;
    const existingTag = execSync(`git tag --list ${tagName}`, { encoding: 'utf-8' }).trim();
    if (existingTag) {
      throw new Error(`Tag ${tagName} already exists`);
    }

    // Guard: a redesign that moves the version must not leave the site stale silently
    const footerVersion = /(?<=Tabaru v)\d+\.\d+\.\d+(?:-[a-zA-Z0-9.]+)?/;
    const html = readFileSync(PATH_TO_WEBSITE, { encoding: 'utf-8' });
    if (!footerVersion.test(html)) {
      throw new Error(`No version found in ${PATH_TO_WEBSITE}`);
    }
    const updatedHtml = html.replace(footerVersion, newVersion);

    console.log(`Bumping version from ${currentVersion} to ${newVersion}`);

    // Update manifest.json
    manifest.version = newVersion;
    writeFileSync(PATH_TO_MANIFEST, JSON.stringify(manifest, null, 2) + '\n', { encoding: 'utf-8' });

    // Update package.json
    const pkg = JSON.parse(readFileSync(PATH_TO_PACKAGE, { encoding: 'utf-8' }));
    pkg.version = newVersion;
    writeFileSync(PATH_TO_PACKAGE, JSON.stringify(pkg, null, 2) + '\n', { encoding: 'utf-8' });

    // Update website footer version
    writeFileSync(PATH_TO_WEBSITE, updatedHtml, { encoding: 'utf-8' });

    // create git tag locally first, then push commit + tag together
    execSync(`git add ${PATH_TO_MANIFEST} ${PATH_TO_PACKAGE} ${PATH_TO_WEBSITE}`);
    execSync(`git commit -m "release: bump version to ${newVersion}"`);
    execSync(`git tag ${tagName}`);
    execSync(`git push origin`);
    execSync(`git push origin ${tagName}`);
    console.log('done!');
  } catch (err) {
    console.error('Error during version bump:', err.message);
    process.exit(1);
  }
})();
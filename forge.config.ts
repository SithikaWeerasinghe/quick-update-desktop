import type { ForgeConfig } from '@electron-forge/shared-types';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';
import packageMetadata from './package.json';

const { name, productName, version, description } = packageMetadata;
const windowsIcon = path.join(__dirname, 'assets', 'icon.ico');
const setupFilename = (arch: string) => `Quick-Update-${version}-Windows-${arch}-Setup.exe`;

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    appCopyright: ' ',
    executableName: name,
    icon: windowsIcon,
    extraResource: [
      windowsIcon,
      path.join(__dirname, 'LICENSE'),
      path.join(__dirname, 'THIRD-PARTY-NOTICES.txt'),
    ],
    win32metadata: {
      ProductName: productName,
      FileDescription: description,
    },
  },
  rebuildConfig: {},
  makers: [
    new MakerSquirrel((arch) => ({
      setupExe: setupFilename(arch),
      setupIcon: windowsIcon,
      // Omit Squirrel's default Electron icon download from the package metadata.
      nuspecTemplate: path.join(__dirname, 'assets', 'squirrel.nuspec'),
    })),
    new MakerZIP({}, ['darwin']),
    new MakerRpm({}),
    new MakerDeb({}),
  ],
  hooks: {
    postMake: async (_config, results) => {
      if (process.platform !== 'win32') return;
      const editResources = promisify(execFile);
      const rcedit = path.resolve(
        path.dirname(require.resolve('electron-winstaller/package.json')),
        'vendor', 'rcedit.exe',
      );
      for (const { platform, arch, artifacts } of results) {
        if (platform !== 'win32') continue;
        const setup = artifacts.find((file) => path.basename(file) === setupFilename(arch));
        if (!setup) continue;
        // Squirrel uses the description as the setup ProductName.
        await editResources(rcedit, [
          setup,
          '--set-version-string', 'ProductName', productName,
          '--set-version-string', 'LegalCopyright', ' ',
        ], { windowsHide: true });
      }
    },
  },
  plugins: [
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main.ts',
          config: 'vite.main.config.ts',
          target: 'main',
        },
        {
          entry: 'src/preload.ts',
          config: 'vite.preload.config.ts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;

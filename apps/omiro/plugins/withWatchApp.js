const fs = require('node:fs');
const path = require('node:path');

const { withDangerousMod, withXcodeProject } = require('expo/config-plugins');

const WATCH_TARGET = 'OmiroWatch';
const WATCH_SOURCE_NAME = 'OmiroWatch';
// From the generated ios/ directory to the local Swift package next to the Watch app sources.
const WATCH_CORE_RELATIVE_PATH = '../watch/OmiroWatchCore';
const SWIFT_PRODUCTS = [
  'WatchLinkModel',
  'WatchDecision',
  'WatchRuntime',
  'WatchPresentation',
  'VoiceTelemetry',
];

const unquote = (value) => (typeof value === 'string' ? value.replace(/^"|"$/g, '') : value);

function findTarget(project) {
  const targets = project.pbxNativeTargetSection();
  for (const key of Object.keys(targets)) {
    if (key.endsWith('_comment')) continue;
    if (unquote(targets[key].name) === WATCH_TARGET) return { uuid: key, target: targets[key] };
  }
  return null;
}

function targetBuildConfigurations(project, targetUuid) {
  const target = project.pbxNativeTargetSection()[targetUuid];
  const list = project.pbxXCConfigurationList()[target.buildConfigurationList];
  const configurations = project.pbxXCBuildConfigurationSection();
  return (list?.buildConfigurations ?? [])
    .map((entry) => configurations[unquote(entry.value)])
    .filter(Boolean);
}

function updateTargetSettings(project, targetUuid, settings) {
  for (const configuration of targetBuildConfigurations(project, targetUuid)) {
    configuration.buildSettings = { ...configuration.buildSettings, ...settings };
  }
}

function addSwiftPackageProducts(project, objects, watchTarget) {
  objects.XCLocalSwiftPackageReference = objects.XCLocalSwiftPackageReference ?? {};
  const existingPackage = Object.keys(objects.XCLocalSwiftPackageReference).find(
    (key) =>
      !key.endsWith('_comment') &&
      objects.XCLocalSwiftPackageReference[key].relativePath === WATCH_CORE_RELATIVE_PATH,
  );
  const packageUuid = existingPackage ?? project.generateUuid();
  if (!existingPackage) {
    objects.XCLocalSwiftPackageReference[packageUuid] = {
      isa: 'XCLocalSwiftPackageReference',
      relativePath: WATCH_CORE_RELATIVE_PATH,
    };
    objects.XCLocalSwiftPackageReference[`${packageUuid}_comment`] =
      `XCLocalSwiftPackageReference "${WATCH_SOURCE_NAME}"`;
    const projectSection = project.getFirstProject().firstProject;
    projectSection.packageReferences = projectSection.packageReferences ?? [];
    projectSection.packageReferences.push({
      value: packageUuid,
      comment: `XCLocalSwiftPackageReference "${WATCH_SOURCE_NAME}"`,
    });
  }

  objects.XCSwiftPackageProductDependency = objects.XCSwiftPackageProductDependency ?? {};
  const frameworksPhase = objects.PBXFrameworksBuildPhase[watchTarget.frameworksPhaseUuid];
  const productDependencies = [];
  for (const product of SWIFT_PRODUCTS) {
    const dependencyUuid = project.generateUuid();
    objects.XCSwiftPackageProductDependency[dependencyUuid] = {
      isa: 'XCSwiftPackageProductDependency',
      package: packageUuid,
      productName: product,
    };
    objects.XCSwiftPackageProductDependency[`${dependencyUuid}_comment`] = product;
    productDependencies.push({ value: dependencyUuid, comment: product });

    const buildFileUuid = project.generateUuid();
    objects.PBXBuildFile[buildFileUuid] = {
      isa: 'PBXBuildFile',
      productRef: dependencyUuid,
      productRef_comment: product,
    };
    objects.PBXBuildFile[`${buildFileUuid}_comment`] = `${product} in Frameworks`;
    frameworksPhase.files.push({
      value: buildFileUuid,
      comment: `${product} in Frameworks`,
    });
  }
  watchTarget.target.packageProductDependencies = productDependencies;
}

module.exports = function withWatchApp(config) {
  config = withDangerousMod(config, [
    'ios',
    async (config) => {
      const source = path.join(config.modRequest.projectRoot, 'watch', WATCH_SOURCE_NAME);
      const destination = path.join(config.modRequest.platformProjectRoot, WATCH_SOURCE_NAME);
      fs.rmSync(destination, { recursive: true, force: true });
      fs.cpSync(source, destination, { recursive: true });
      return config;
    },
  ]);

  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    const objects = project.hash.project.objects;

    if (findTarget(project)) return config;

    const appTarget = project.getFirstTarget();
    const bundleIdentifier = config.ios?.bundleIdentifier ?? config.bundleIdentifier;
    if (!bundleIdentifier) {
      throw new Error('withWatchApp needs ios.bundleIdentifier.');
    }
    const watchBundleIdentifier = `${bundleIdentifier}.watchkitapp`;
    const appleTeamId = config.ios?.appleTeamId;

    project.addTarget(WATCH_TARGET, 'application', WATCH_SOURCE_NAME, watchBundleIdentifier);
    const watchTarget = findTarget(project);
    if (!watchTarget) throw new Error('Could not create the OmiroWatch target.');
    const watchTargetUuid = watchTarget.uuid;

    project.addBuildPhase([], 'PBXSourcesBuildPhase', 'Sources', watchTargetUuid);
    const frameworksBuildPhase = project.addBuildPhase(
      [],
      'PBXFrameworksBuildPhase',
      'Frameworks',
      watchTargetUuid,
    );
    project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', watchTargetUuid);

    const sourceDirectory = path.join(config.modRequest.projectRoot, 'watch', WATCH_SOURCE_NAME);
    const mainGroup = project.getFirstProject().firstProject.mainGroup;

    for (const fileName of fs.readdirSync(sourceDirectory).sort()) {
      const relativePath = `${WATCH_SOURCE_NAME}/${fileName}`;
      if (fileName.endsWith('.swift')) {
        const file = project.addSourceFile(relativePath, { target: watchTargetUuid }, mainGroup);
        if (!file) throw new Error(`Could not add ${relativePath} to the Watch target.`);
      } else if (fileName.endsWith('.xcassets')) {
        const file = project.addResourceFile(relativePath, { target: watchTargetUuid }, mainGroup);
        if (!file) throw new Error(`Could not add ${relativePath} to the Watch target.`);
      } else if (fileName === 'Info.plist') {
        project.addFile(relativePath, mainGroup, { target: watchTargetUuid });
      }
    }

    const settings = {
      ASSETCATALOG_COMPILER_APPICON_NAME: 'AppIcon',
      CODE_SIGN_STYLE: 'Automatic',
      CURRENT_PROJECT_VERSION: '1',
      DEVELOPMENT_TEAM: appleTeamId ?? '',
      GENERATE_INFOPLIST_FILE: 'NO',
      INFOPLIST_FILE: `${WATCH_SOURCE_NAME}/Info.plist`,
      INFOPLIST_KEY_WKApplication: 'YES',
      INFOPLIST_KEY_WKCompanionAppBundleIdentifier: bundleIdentifier,
      INFOPLIST_KEY_WKWatchKitApp: 'YES',
      LD_RUNPATH_SEARCH_PATHS:
        '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
      MARKETING_VERSION: config.version ?? '1.0.0',
      OMIRO_WATCH_DISPLAY_NAME: `"${config.name ?? 'Omiro'}"`,
      PRODUCT_BUNDLE_IDENTIFIER: watchBundleIdentifier,
      PRODUCT_NAME: WATCH_TARGET,
      SDKROOT: 'watchos',
      SKIP_INSTALL: 'YES',
      SUPPORTED_PLATFORMS: '"watchos watchsimulator"',
      SWIFT_VERSION: '5.0',
      TARGETED_DEVICE_FAMILY: '4',
      WATCHOS_DEPLOYMENT_TARGET: '10.0',
      WK_COMPANION_APP_BUNDLE_IDENTIFIER: bundleIdentifier,
    };
    updateTargetSettings(project, watchTargetUuid, settings);

    addSwiftPackageProducts(project, objects, {
      ...watchTarget,
      frameworksPhaseUuid: frameworksBuildPhase.uuid,
    });

    // xcode's addTargetDependency silently no-ops without these sections on an app-only template.
    objects.PBXTargetDependency = objects.PBXTargetDependency ?? {};
    objects.PBXContainerItemProxy = objects.PBXContainerItemProxy ?? {};
    project.addTargetDependency(appTarget.uuid, [watchTargetUuid]);

    const productReference = watchTarget.target.productReference;
    const productName = `${WATCH_TARGET}.app`;
    const embedBuildFileUuid = project.generateUuid();
    objects.PBXBuildFile[embedBuildFileUuid] = {
      isa: 'PBXBuildFile',
      fileRef: productReference,
      settings: { ATTRIBUTES: '(CodeSignOnCopy, RemoveHeadersOnCopy, )' },
    };
    objects.PBXBuildFile[`${embedBuildFileUuid}_comment`] = `${productName} in Embed Watch Content`;

    const embedPhaseUuid = project.generateUuid();
    objects.PBXCopyFilesBuildPhase = objects.PBXCopyFilesBuildPhase ?? {};
    objects.PBXCopyFilesBuildPhase[embedPhaseUuid] = {
      isa: 'PBXCopyFilesBuildPhase',
      buildActionMask: '2147483647',
      dstPath: '"$(CONTENTS_FOLDER_PATH)/Watch"',
      dstSubfolderSpec: '16',
      files: [{ value: embedBuildFileUuid, comment: `${productName} in Embed Watch Content` }],
      name: '"Embed Watch Content"',
      runOnlyForDeploymentPostprocessing: '0',
    };
    objects.PBXCopyFilesBuildPhase[`${embedPhaseUuid}_comment`] = 'Embed Watch Content';
    objects.PBXNativeTarget[appTarget.uuid].buildPhases.push({
      value: embedPhaseUuid,
      comment: 'Embed Watch Content',
    });

    return config;
  });
};

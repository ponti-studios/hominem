const { withPodfile } = require('expo/config-plugins');

// CocoaPods can't depend on a Swift package, so each one is attached to the pod that imports it.
const PACKAGES = [
  {
    pod: 'HominemAuthBridge',
    product: 'HominemAuth',
    url: 'https://github.com/charlesponti/HominemAuth.git',
    version: '0.2.0',
  },
  {
    pod: 'VoiceTranscriber',
    product: 'Transcribe',
    url: 'https://github.com/ponti-studios/transcribe.git',
    revision: 'b457fb9694c88df62388d37ae894b3e6eff6cff7',
    // Point this at a local clone to build against unreleased changes.
    localPath: process.env.TRANSCRIBE_PACKAGE_PATH,
  },
];

const INSTALLER = `
def add_swift_package(installer, pod:, product:, url:, version: nil, revision: nil, local_path: nil)
  project = installer.pods_project
  kind = local_path ? 'XCLocalSwiftPackageReference' : 'XCRemoteSwiftPackageReference'
  package = project.root_object.package_references.find do |reference|
    reference.isa == kind && (local_path ? reference.relative_path == local_path : reference.repositoryURL == url)
  end
  unless package
    package = project.new(Xcodeproj::Project::Object.const_get(kind))
    if local_path
      package.relative_path = local_path
    else
      package.repositoryURL = url
      package.requirement = if revision
        { 'kind' => 'revision', 'revision' => revision }
      else
        { 'kind' => 'upToNextMinorVersion', 'minimumVersion' => version }
      end
    end
    project.root_object.package_references << package
  end
  target = project.targets.find { |candidate| candidate.name == pod }
  raise "Could not find #{pod} pod target" unless target
  dependency = target.package_product_dependencies.find { |candidate| candidate.product_name == product }
  unless dependency
    dependency = project.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
    dependency.package = package
    dependency.product_name = product
    target.package_product_dependencies << dependency
  end
  unless target.frameworks_build_phase.files.any? { |build_file| build_file.product_ref == dependency }
    build_file = project.new(Xcodeproj::Project::Object::PBXBuildFile)
    build_file.product_ref = dependency
    target.frameworks_build_phase.files << build_file
  end
  project.save
end
`;

const quote = (value) => `'${value.replaceAll("'", "\\\\'")}'`;

function installCall({ pod, product, url, version, revision, localPath }) {
  const pin = revision ? `revision: ${quote(revision)}` : `version: ${quote(version)}`;
  const local = localPath ? `, local_path: ${quote(localPath)}` : '';
  return `    add_swift_package(installer, pod: ${quote(pod)}, product: ${quote(product)}, url: ${quote(url)}, ${pin}${local})`;
}

function withSwiftPackages(config) {
  return withPodfile(config, (config) => {
    let { contents } = config.modResults;
    if (contents.includes('def add_swift_package(')) {
      return config;
    }
    const postInstallCall = `    react_native_post_install(\n      installer,\n      config[:reactNativePath],\n      :mac_catalyst_enabled => false,\n      :ccache_enabled => ccache_enabled?(podfile_properties),\n    )`;
    if (!contents.includes(postInstallCall)) {
      throw new Error('Could not locate the Omiro Podfile post_install hook.');
    }
    contents = contents.replace(
      postInstallCall,
      `${postInstallCall}\n${PACKAGES.map(installCall).join('\n')}`,
    );
    config.modResults.contents = `${contents}\n${INSTALLER}`;
    return config;
  });
}

module.exports = withSwiftPackages;

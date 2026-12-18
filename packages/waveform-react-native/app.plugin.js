const { withPodfile } = require('expo/config-plugins');

// CocoaPods cannot depend on a Swift package directly, so attach the Waveform Swift package
// products to the WaveformOrb pod target during Expo prebuild.
const SWIFT_PACKAGE_URL = 'https://github.com/charlesponti/waveform.git';
const SWIFT_PACKAGE_VERSION = '0.5.4';
const LOCAL_PATH = process.env.WAVEFORM_PACKAGE_PATH;

const HELPER = `
def add_waveform_swift_package(installer, pod:, product:, url:, version: nil, local_path: nil)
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
      package.requirement = { 'kind' => 'upToNextMinorVersion', 'minimumVersion' => version }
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

function quote(value) {
  return `'${value.replaceAll("'", "\\\\'")}'`;
}

function installCall(product) {
  if (LOCAL_PATH) {
    return `    add_waveform_swift_package(installer, pod: 'WaveformOrb', product: '${product}', url: ${quote(SWIFT_PACKAGE_URL)}, local_path: ${quote(LOCAL_PATH)})`;
  }
  return `    add_waveform_swift_package(installer, pod: 'WaveformOrb', product: '${product}', url: ${quote(SWIFT_PACKAGE_URL)}, version: ${quote(SWIFT_PACKAGE_VERSION)})`;
}

function withWaveformOrb(config) {
  return withPodfile(config, (config) => {
    let { contents } = config.modResults;
    if (contents.includes('add_waveform_swift_package(installer')) {
      return config;
    }
    const postInstallCall = `    react_native_post_install(\n      installer,\n      config[:reactNativePath],\n      :mac_catalyst_enabled => false,\n      :ccache_enabled => ccache_enabled?(podfile_properties),\n    )`;
    if (!contents.includes(postInstallCall)) {
      throw new Error('Could not locate the Podfile post_install hook to attach WaveformOrb.');
    }
    const calls = [installCall('WaveformCore'), installCall('WaveformUI')].join('\n');
    contents = contents.replace(postInstallCall, `${postInstallCall}\n${calls}`);
    config.modResults.contents = `${contents}\n${HELPER}`;
    return config;
  });
}

module.exports = withWaveformOrb;

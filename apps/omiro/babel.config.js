module.exports = function (api) {
  api.cache(true);

  return {
    presets: [
      [
        'babel-preset-expo',
        {
          reactCompiler: false,
          lazyImports: true,
        },
      ],
    ],
    plugins: ['react-native-reanimated/plugin'],
  };
};

const ENTRIES = ['background', 'content', 'newtab', 'popup', 'settings'].map((name) => `scripts/${name}`);

export function webpack(config, { dev, vendor }) {
  const useModuleOutput = vendor !== 'firefox';

  // The toolbox turns every source file into its own bundle; ship only the real entries.
  const getEntries = config.entry;
  config.entry = () => {
    const entries = getEntries();
    return Object.fromEntries(ENTRIES.map((name) => [name, entries[name]]));
  };

  if (!config.module.rules.some(rule => rule.test && rule.test.toString().includes('css'))) {
    config.module.rules.push({
      test: /\.css$/,
      use: ['style-loader', 'css-loader']
    });
  }

  config.module.rules.push({
    test: /\.woff2$/,
    type: 'asset/resource',
    generator: { filename: 'fonts/[name][ext]' },
  });

  config.module.rules.push({
    test: /\.(vert|frag)$/,
    type: 'asset/source',
  });

  config.output = {
    ...config.output,
    publicPath: '/',
    environment: {
      ...config.output?.environment,
      module: useModuleOutput
    }
  };

  if (useModuleOutput) {
    config.output = {
      ...config.output,
      module: true,
      chunkFormat: 'module'
    };
  } else {
    delete config.output.module;
    delete config.output.chunkFormat;
  }

  config.experiments = { ...config.experiments, outputModule: useModuleOutput };

  if (!dev) {
    config.devtool = false;
  }

  return config;
}

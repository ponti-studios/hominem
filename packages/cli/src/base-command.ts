import { Command } from '@oclif/core';

import { applyEnvDefaults } from './env.js';

export abstract class PassthroughCommand extends Command {
  static override strict = false;

  protected abstract main(args: string[]): number | Promise<number>;

  async run(): Promise<void> {
    this.parsed = true;
    applyEnvDefaults();
    process.exitCode = await this.main(this.argv);
  }
}

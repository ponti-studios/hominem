import { runYtm } from '@hominem/youtube-music';

import { fetchPlaylist } from '../agent/connectors/spotify/spotify.ts';
import { logEvent } from '../agent/log/agent_log.ts';
import { PassthroughCommand } from '../base-command.js';

export default class Ytm extends PassthroughCommand {
  static override summary = 'YouTube Music connector';

  protected main(args: string[]) {
    return runYtm(args, { log: logEvent, fetchSpotifyPlaylist: fetchPlaylist });
  }
}

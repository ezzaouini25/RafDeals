import { Fragment, cloneElement, isValidElement } from 'react';
import { domToReact } from 'html-react-parser';
import { getSiteShell } from '@/lib/site-shell';
import { splitHeaderScript } from '@/lib/consent-scripts';

interface HeaderScriptsProps {
  placement: 'head_open' | 'head_close' | 'body_open' | 'body_close';
}

// Writes the admin tags that need no consent. The rest is loaded by ConsentLoader.
export default async function HeaderScripts({ placement }: HeaderScriptsProps) {
  const { headerScripts: scripts } = await getSiteShell();

  return (
    <>
      {scripts
        .filter((script) => script.placement === placement)
        .map((script) => {
          const { page } = splitHeaderScript(script);
          if (page.length === 0) return null;
          const parsed = domToReact(page);
          return (
            <Fragment key={script.id}>
              {(Array.isArray(parsed) ? parsed : [parsed]).map((tag: any, index) => {
                if (!isValidElement<any>(tag)) return tag;
                // React moves meta and link tags to the top of <head>. An itemProp tells
                // it to leave a tag where it is, so the order stays as the admin wrote it.
                const moves = placement.startsWith('head') && (tag.type === 'meta' || tag.type === 'link');
                return cloneElement(tag, moves ? { key: index, itemProp: '' } : { key: index });
              })}
            </Fragment>
          );
        })}
    </>
  );
}

import { renderDirectoryPage } from "./directory-page.js";

const SCHEDULE = [
  {
    date: "2026-04-01T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/April.png",
  },
  {
    date: "2026-04-22T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/May.png",
  },
  {
    date: "2026-05-20T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/June.png",
  },
  {
    date: "2026-06-24T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/July.png",
  },
  {
    date: "2026-07-22T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/August.png",
  },
  {
    date: "2026-08-19T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/September.png",
  },
  {
    date: "2026-09-23T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/October.png",
  },
  {
    date: "2026-10-21T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/November.png",
  },
  {
    date: "2026-11-11T00:00:00Z",
    image: "https://www.gc-ems.com/files/gallery/4/December.png",
  },
];

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/directory") {
      return new Response(renderDirectoryPage(), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/monthly-image") {
      const selectedImage = getScheduledImage(new Date());
      return Response.redirect(selectedImage, 302);
    }

    if (request.method === "GET" && url.pathname === "/") {
      return new Response("Monthly image redirect worker. Interactive directory available at /directory.", {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    return new Response("Not found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  },
};

function getScheduledImage(now) {
  let selectedImage = SCHEDULE[0].image;

  for (const item of SCHEDULE) {
    if (now >= new Date(item.date)) {
      selectedImage = item.image;
    }
  }

  return selectedImage;
}

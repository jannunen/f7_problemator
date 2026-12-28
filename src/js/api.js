import axios from 'axios'
export const webendpoint =import.meta.env.VITE_API_HOST
export const endpoint = webendpoint+"/api/v03"
import climber from './api.climber'


const formatDate = (date) => {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return `${year}-${month < 10 ? `0${month}` : month}-${
    day < 10 ? `0${day}` : day
  }`;
};

const api = {
  climber,
  async requestOtp(payload) {
    const ret = await axios.post(endpoint + '/auth/otp/request', payload)
    return ret.data
  },
  async verifyOtp(payload) {
    const ret = await axios.post(endpoint + '/auth/otp/verify', payload)
    return ret.data
  },
  async refreshToken() {
    const ret = await axios.post(endpoint + '/auth/otp/refresh')
    return ret.data
  },
  // Trades a Supabase token for ours. Everything after this call is ordinary
  // authenticated API traffic — Supabase is not involved again.
  // Training: coaching invitations, the programme a coach set, and recording
  // what was actually done.
  async coachInvitations() {
    const ret = await axios.get(endpoint + '/training/invitations')
    return ret.data
  },
  async respondToCoachInvitation({ id, accept, reason }) {
    const ret = await axios.post(endpoint + `/training/invitations/${id}`, { accept, reason })
    return ret.data
  },
  async myTrainingAssignments() {
    const ret = await axios.get(endpoint + '/training/assignments')
    return ret.data
  },
  async markTrainingFeedbackRead({ id, read = true }) {
    const ret = await axios.post(endpoint + `/training/sessions/${id}/feedback-read`, { read })
    return ret.data
  },
  async trainingAssignment(id) {
    const ret = await axios.get(endpoint + `/training/assignments/${id}`)
    return ret.data
  },
  async completeTrainingSession({ id, completed = true, trainingsessionId = null, gymid = null, feeling = null, notes = null }) {
    const ret = await axios.post(endpoint + `/training/sessions/${id}/complete`, {
      completed,
      trainingsession_id: trainingsessionId,
      // The gym and how it felt go into the climber's own training log, which
      // is where a completed session actually lives.
      gymid,
      feeling,
      notes
    })
    return ret.data
  },
  async recordTrainingResult({ itemId, ...values }) {
    const ret = await axios.post(endpoint + `/training/items/${itemId}/result`, values)
    return ret.data
  },
  async messageThreads() {
    const ret = await axios.get(endpoint + '/training/messages')
    return ret.data
  },
  async messageThread(id) {
    const ret = await axios.get(endpoint + `/training/messages/${id}`)
    return ret.data
  },
  async sendMessage(id, body) {
    const ret = await axios.post(endpoint + `/training/messages/${id}`, { body })
    return ret.data
  },
  // Who this climber is actually coached by. Needed before they can start a
  // conversation: a climber has no other way to learn their coach's id.
  async myCoaches() {
    const ret = await axios.get(endpoint + '/training/coaches')
    return ret.data
  },
  // Open-or-get. The server decides whether the relationship allows it, and
  // hands back the existing thread when there already is one.
  async openDirectThread(coachClimberId) {
    const ret = await axios.post(endpoint + '/training/messages/direct', { climber_id: coachClimberId })
    return ret.data
  },
  async markThreadRead(id) {
    const ret = await axios.post(endpoint + `/training/messages/${id}/read`)
    return ret.data
  },
  // Ada, the virtual coach: whether this climber has her, whether to offer
  // her, and what hiring costs. One payload for all of it — see
  // queries.virtualCoach in queryKeys.js for why it is not gym-scoped.
  async getVirtualCoach() {
    const ret = await axios.get(endpoint + '/coaching/virtual')
    return ret.data
  },
  // Same response shape as getVirtualCoach, refreshed after the hire takes
  // effect — including thread_id, which is null until now.
  async hireVirtualCoach() {
    const ret = await axios.post(endpoint + '/coaching/virtual/hire')
    return ret.data
  },
  // Both Stripe-hosted: a checkout page to start paying (returns { url }),
  // and a billing portal to manage an existing subscription (returns { url },
  // or a 422 the caller must handle — nothing to manage before a first
  // payment). Neither is ever rendered here; the client's only job is to
  // fetch the URL and leave for it. No card data reaches this app.
  async checkoutVirtualCoach() {
    const ret = await axios.post(endpoint + '/coaching/virtual/checkout')
    return ret.data
  },
  async virtualCoachPortal() {
    const ret = await axios.post(endpoint + '/coaching/virtual/portal')
    return ret.data
  },
  // Ending a coaching relationship — Ada's or a human coach's; it is one
  // table and one endpoint. Deliberately narrow: it ends the coaching and
  // nothing else. The programme stays with the climber (the server has
  // always treated it as theirs once assigned) and any Stripe subscription
  // keeps running, so the caller has to say both of those out loud rather
  // than letting a climber assume one button did all three.
  async endCoachRelationship(id) {
    const ret = await axios.delete(endpoint + `/training/relationships/${id}`)
    return ret.data
  },
  // Stopping a programme, which is a different thing again: the plan ends
  // and leaves the training list, the coach stays, the subscription stays.
  // Idempotent server-side, so a double-tap is not an error.
  async cancelTrainingAssignment(id) {
    const ret = await axios.post(endpoint + `/training/assignments/${id}/cancel`)
    return ret.data
  },
  // A board or personal session: what was climbed, how hard, how many tries.
  // One entry per ascent — tries are per climb, so three flashes and two
  // redpoints at the same grade is five entries. See BoardSessionController.
  // Today's score and the climber's best day, summed from grade.score.
  async myDayScore() {
    const ret = await axios.get(endpoint + '/my/day-score')
    return ret.data
  },
  async saveBoardSession(payload) {
    const ret = await axios.post(endpoint + '/board-session', payload)
    return ret.data
  },
  async socialExchange(accessToken) {
    const ret = await axios.post(endpoint + '/auth/social/exchange', {
      access_token: accessToken
    })
    return ret.data
  },
  async newProblems(payload) {
    const ret = await axios.get(endpoint+"/gym/"+payload+"/problems/new")
    return ret.data
  },
  async getFeed(payload) {
    const ret =  await axios.get(endpoint+"/social/feed")
    return ret.data
  },
  async getPublicAscents(payload) {
    const ret = await (await fetch(endpoint+"/problem/"+payload+"/ascents/public")).json()
    return ret
  },
  async rankingtop10(payload) {
    let ret = null
    ret = await axios.get(endpoint + `/ranking/top10/?climber_id=${payload.climber_id}&ranking_id=${payload.ranking_id}&country=${payload.country}` + (payload.gym != null ? `&gym=${payload.gym}` : ''))
    return ret.data

  },
  async ranking(payload) {
    // pagination defines the urls 
    let ret = null
    // A gym ranking is asked for with ?gym=<id>; the backend ignores country
    // then. Pagination links the backend hands back already carry ?gym=.
    if (payload != null && payload.gym != null) {
      ret = await axios.get(payload.url != null ? payload.url : endpoint+"/ranking?gym="+payload.gym)
    } else if (payload != null && payload.url != null) {
      ret = await axios.get(payload.url+"&country="+payload?.country)
    } else {
      ret = await axios.get(endpoint+"/ranking?country="+payload?.country)
    }
    return ret.data
  },
  async version() {
    const ret = await axios.get(endpoint+"/version")
    return ret.data
  },
  async requestSync(payload) {
    const ret = await axios.post(endpoint+"/climber/"+payload.climberid+"/request_sync",payload)
    return ret.data
  },
  async getCompResults(payload,prefix='') {
    // A competition with stages takes &stage=<id>; without one the URL is today's.
    const stage = payload.stage !== null && payload.stage !== undefined ? "&stage="+payload.stage : ""
    const ret = await axios.get(endpoint+prefix+"/competitions/"+payload.compid+"/results/?json=true&key="+payload.point_entry_key+stage)
    return ret.data
  },
  async getPointsPerRoute(payload,prefix='') {
    const ret = await axios.get(endpoint+prefix+"/competitions/"+payload.compid+"/points_per_route/?key="+payload.point_entry_key)
    return ret.data
  },
  async getCompRouteStats(payload) {
    const ret = await axios.get(endpoint+"/competitions/"+payload.compid+"/route-stats")
    return ret.data
  },
  async fetchCompAscents(payload) {
    const ret = await axios.get(endpoint+"/competitions/"+payload.compid+"/ascents/"+payload.contenderid)
    return ret.data
  },
  async removeCompAscent(payload) {
    const ret = await axios.delete(endpoint+"/competitions/ascents/"+payload.tickid)
    return ret.data
  },
  async removeJudgeAscent(payload) {
    // A judge deletes a contender's ascent in THIS competition (stage-gated).
    const ret = await axios.delete(endpoint + "/competitions/" + payload.compid + "/ascents/" + payload.tickid)
    return ret.data
  },
  async getArchiveDay(payload) {
    const ret = await axios.get(endpoint+"/climber/archive/span/"+payload.type+"?span="+payload.span)
    return ret.data
  },
  async getTickDates(payload) {
    const ret = await axios.get(endpoint+"/climber/archive/dates",payload)
    return ret.data
  },
  async addCompAscent(payload) {
    const ret = await axios.post(endpoint+"/competitions/"+payload.comp_id+"/add_ascent",payload)
    return ret.data
  },
  async addCheckpointAscent(payload) {
    // A judge records a checkpoint for a contender: one problem id, 1-based index.
    const ret = await axios.post(endpoint+"/competitions/"+payload.compid+"/add_ascent",{
      contender: payload.contender,
      problemid: [payload.problemid],
      checkpoint: payload.checkpoint,
    })
    return ret.data
  },
  async addTopAscent(payload) {
    // routeid as an ARRAY is taken by the backend as problem ids.
    const ret = await axios.post(endpoint+"/competitions/"+payload.compid+"/add_ascent",{
      contender: payload.contender,
      routeid: [payload.problemid],
      tries_top: payload.tries_top,
      tries_bonus: payload.tries_bonus,
    })
    return ret.data
  },
  async saveCheckpoint(payload, prefix = '') {
    // attempts/zone_tries/replace are the zone tries full-state write; leaving
    // them out is the old checkpoint-only write (server keeps the max).
    const body = { problemid: payload.problemid, checkpoint: payload.checkpoint }
    if (payload.attempts != null) {
      body.attempts = payload.attempts
      body.zone_tries = payload.zone_tries ?? {}
      body.replace = !!payload.replace
    }
    if (payload.score != null) body.score = payload.score
    let url = endpoint + prefix + "/competitions/" + payload.compid + "/checkpoints"
    if (payload.point_entry_key) {
      url += "?key=" + payload.point_entry_key
    }
    const ret = await axios.post(url, body)
    return ret.data
  },
  async deleteCheckpoint(payload, prefix = '') {
    let url = endpoint + prefix + "/competitions/" + payload.compid + "/checkpoints/" + payload.problemid
    if (payload.point_entry_key) {
      url += "?key=" + payload.point_entry_key
    }
    const ret = await axios.delete(url)
    return ret.data
  },
  async findContenderInComp(payload) {
    const ret = await axios.get(endpoint+"/competitions/findcontenderincomp?term="+payload.term+"&compid="+payload.compid)
    return ret.data
  },
  async getClimberByKey(payload,prefix='') {
    // The ?key is needed so that the compkey guard can get it.
    const ret = await axios.get(endpoint+prefix+"/climber/key/"+payload.compid+"/"+payload.key+"/?key="+payload.key)
    return ret.data
  },
  async getClimber(payload) {
    const ret = await axios.get(endpoint+"/climber/auth_user")
    return ret.data
  },
  async unRegisterToComp(payload) {
    const ret = await axios.post(endpoint+"/competitions/resign_comp",payload)
    return ret.data
  },
  async registerToComp(payload) {
    const ret = await axios.post(endpoint+"/competitions/join_comp",payload)
    return ret.data
  },
  async getCompetition(payload,prefix='') {
    const ret = await axios.get(endpoint+prefix+"/competitions/"+payload.compid+"/?key="+payload.point_entry_key)
    return ret.data
  },
  async getUpcomingCompetitions(payload) {
    const ret = await axios.get(endpoint+"/competitions/upcoming",payload)
    return ret.data
  },
  /** The climber's own casual competitions: made, joined or invited to; and whether they may make another. */
  async getMyCasualComps() {
    const ret = await axios.get(endpoint+"/competitions/casual")
    return ret.data
  },
  /** People the climber follows or is followed by: who they can invite. */
  async getCasualInvitable() {
    const ret = await axios.get(endpoint+"/competitions/casual/invitable")
    return ret.data
  },
  async createCasualComp(payload) {
    const ret = await axios.post(endpoint+"/competitions/casual",payload)
    return ret.data
  },
  async joinCasualComp(compid) {
    const ret = await axios.post(endpoint+"/competitions/"+compid+"/casual-join")
    return ret.data
  },
  async addCasualInvites({ compid, invitees }) {
    const ret = await axios.post(endpoint+"/competitions/"+compid+"/casual-invites",{ invitees })
    return ret.data
  },
  async searchCompetitions(q) {
    const ret = await axios.get(endpoint+"/competitions/search", { params: { q } })
    return ret.data
  },
  async saveSettings(payload) {
    const ret = await axios.post(endpoint+"/settings/user",payload)
    return ret.data
  },
  async setToken(payload) {
    const ret = await axios.post(endpoint+"/tick/",payload)
    return ret.data
  },
  async likeProblem(id) {
    const ret = await axios.post(endpoint+`/problem/${id}/like`)
    return ret.data
  },
  async dislikeProblem(id) {
    const ret = await axios.post(endpoint+`/problem/${id}/dislike`)
    return ret.data
  },
  async commentProblem(payload) {
    const ret = await axios.post(endpoint+`/problem/${payload.id}/comment`,{comment:payload.comment})
    return ret.data
  },
  async getProblemDetails(id) {
    const ret = await axios.get(endpoint+"/problem/"+id)
    return ret.data
  },
  async searchProblems(payload) {
    const ret = await axios
      .post(endpoint + '/problem/search', {
        text: payload.text,
        gymid: payload.gymid,
      })
    return ret.data

  },
  async getGyms() {
   const ret = await   axios
      .get(endpoint + '/gym')
    return ret.data
  },
  async loadAllTimeTicks() {
   const ret = await   axios .get(endpoint + '/my/ticks')
   return ret.data
  },
  // Spray walls: walls a climber sets their own problems on by picking holds
  // off a photo. is_spray_wall lives on the wall, so the gym has to be asked
  // which of its walls are spray walls before anything else here is reachable.
  async getSprayWalls(gymid) {
    const ret = await axios.get(endpoint + '/gyms/' + gymid + '/spray-walls')
    return ret.data
  },
  async getSprayWallProblems(wallId, params = {}) {
    const ret = await axios.get(endpoint + '/walls/' + wallId + '/spray-wall/problems', { params })
    return ret.data
  },
  // The photo plus the holds that may be picked. Always one image's worth:
  // the server refuses a problem whose holds span two photos.
  async getSprayWallImage(wallId) {
    const ret = await axios.get(endpoint + '/walls/' + wallId + '/spray-wall/image')
    return ret.data
  },
  async getSprayWallProblem(problemId) {
    const ret = await axios.get(endpoint + '/spray-wall/problems/' + problemId)
    return ret.data
  },
  async createSprayWallProblem(payload) {
    const ret = await axios.post(endpoint + '/spray-wall/problems', payload)
    return ret.data
  },
  async getProfile(gymid) {
    const url = endpoint + `/profile?gymid=${gymid}`
    const ret = await axios.get(url)
    return ret.data
  },
  async login( payload) {
    const url = endpoint + "/api/auth/login"
    const ret = await axios.post(url, payload)
    return ret.data
  },
  async deleteTickByProblem(payload,prefix='') {
    let url = endpoint + prefix + "/tick/byproblem/"+payload.problemid
    if (payload.point_entry_key) {
      url += "?key=" + payload.point_entry_key
    }
    const ret = await   axios.delete(url, payload)
    return ret.data

  },
  async deleteTick(payload) {
    const url = endpoint + "/tick/"+payload
    const ret = await axios.delete(url, payload)
    return ret.data
  },
  // The old Vuex `deleteProject` action (now mutations.js's) always called
  // this, but it never existed — every project/pretick delete (TickList.vue and ArchivePage.vue,
  // swipeout or button) threw "api.deleteProject is not a function" and
  // silently failed as an unhandled rejection. /pretick/{id} already exists
  // and does the right thing (TickController@deletePretick).
  async deleteProject(payload) {
    const url = endpoint + "/pretick/"+payload
    const ret = await axios.delete(url, payload)
    return ret.data
  },
  async reportProblem({ id, type, note }) {
    const ret = await axios.post(endpoint + `/problem/${id}/report`, { type, note })
    return ret.data
  },
  async getBadges(gymid) {
    // gymid is required, not optional: the endpoint has no other way to know
    // which gym's badges to answer with, and silently returns an empty set
    // without it.
    const ret = await axios.get(endpoint + "/my/badges", { params: { gymid } })
    return ret.data
  },
  async saveTick(payload,prefix='') {
    let url = endpoint + prefix + "/tick/"
    if (payload.point_entry_key) {
      url += "?key=" + payload.point_entry_key
    }
    const ret = await  axios.post(url, payload)
    return ret.data
  },
};

// A debugging convenience, not part of the module's contract. Guarded so
// importing this file outside a browser — a test runner, for one — does not
// throw on the way past.
if (typeof window !== 'undefined') {
  window.api = api;
}

export default api;
